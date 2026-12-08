import { randomUUID } from 'node:crypto';
import { db } from '$lib/server/db';
import type { Prisma } from '../../../generated/prisma/client';
import {
	CAMPAIGN_DURATION_MS,
	campaignEndDate,
	campaignStartDate,
	getCampaignState
} from './campaign-state';
import { projectPublicOwner, projectSearchableOwner, stripOwnerRelations } from './owner-privacy';
import { searchTerms } from './campaign-search';
import { buildPromiseToPayTexts, ValidationError } from './queries';

// One source of truth for the 30-day rule lives in ./campaign-state (pure, tested).
export { CAMPAIGN_DURATION_MS, campaignEndDate, campaignStartDate, getCampaignState };
export const CAMPAIGN_START_WINDOW_MS = 48 * 60 * 60 * 1000;

export class CampaignNotFoundError extends Error {}

export class ActiveCampaignLimitError extends Error {
	constructor() {
		super('You may only have one active campaign at a time.');
		this.name = 'ActiveCampaignLimitError';
	}
}

export interface CampaignDraft {
	title: string;
	summary: string;
	goalAmountCents: number;
	startDate: string;
}

export function parseCurrencyCents(value: string, maximumCents: number): number | null {
	const normalized = value.trim();
	if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(normalized)) return null;

	const [dollars, cents = ''] = normalized.split('.');
	const amountCents = Number(dollars) * 100 + Number(cents.padEnd(2, '0'));
	if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents > maximumCents) {
		return null;
	}

	return amountCents;
}

export function campaignWindowsOverlap(start: Date, end: Date, otherStart: Date, otherEnd: Date) {
	return start < otherEnd && otherStart < end;
}

export function parseCampaignDraft(form: FormData, now = new Date()): CampaignDraft | null {
	const title = String(form.get('title') ?? '').trim();
	const summary = String(form.get('summary') ?? '').trim();
	const goal = String(form.get('goal') ?? '').trim();
	const startDate = String(form.get('startDate') ?? '').trim();
	const timezoneOffset = Number(form.get('timezoneOffset') ?? 0);
	const goalAmountCents = parseCurrencyCents(goal, 100_000_000);

	if (
		title.length < 3 ||
		title.length > 120 ||
		summary.length < 10 ||
		summary.length > 5000 ||
		goalAmountCents === null ||
		goalAmountCents < 100 ||
		!/^\d{4}-\d{2}-\d{2}$/.test(startDate) ||
		!Number.isInteger(timezoneOffset) ||
		timezoneOffset < -840 ||
		timezoneOffset > 840
	) {
		return null;
	}

	const selectedDateUtc = new Date(`${startDate}T00:00:00.000Z`);
	if (
		Number.isNaN(selectedDateUtc.getTime()) ||
		selectedDateUtc.toISOString().slice(0, 10) !== startDate
	) {
		return null;
	}
	const selectedStart = new Date(selectedDateUtc.getTime() + timezoneOffset * 60_000);
	const localToday = new Date(now.getTime() - timezoneOffset * 60_000);
	const today = new Date(
		Date.UTC(localToday.getUTCFullYear(), localToday.getUTCMonth(), localToday.getUTCDate()) +
			timezoneOffset * 60_000
	);
	if (selectedStart < today) return null;

	const start = Math.max(selectedStart.getTime(), now.getTime());
	if (start > now.getTime() + CAMPAIGN_START_WINDOW_MS) return null;

	return {
		title,
		summary,
		goalAmountCents,
		startDate: new Date(start).toISOString()
	};
}

export async function closeExpiredCampaigns(now = new Date(), ownerId?: string) {
	const legacyDeadline = new Date(now.getTime() - CAMPAIGN_DURATION_MS);
	const expired = await db.campaign.findMany({
		where: {
			...(ownerId ? { ownerId } : {}),
			deletedAt: null,
			status: { in: ['APPROVED', 'PAUSED'] },
			OR: [
				{ deadline: { lte: now } },
				{
					deadline: null,
					OR: [
						{ publishedAt: { lte: legacyDeadline } },
						{ publishedAt: null, createdAt: { lte: legacyDeadline } }
					]
				}
			]
		},
		select: { id: true, deadline: true, publishedAt: true, createdAt: true }
	});

	if (expired.length === 0) return 0;

	const results = await Promise.all(
		expired.map((campaign) =>
			db.campaign.updateMany({
				where: {
					id: campaign.id,
					status: { in: ['APPROVED', 'PAUSED'] }
				},
				data: {
					status: 'CLOSED',
					closedAt:
						campaign.deadline ??
						new Date((campaign.publishedAt ?? campaign.createdAt).getTime() + CAMPAIGN_DURATION_MS)
				}
			})
		)
	);

	return results.reduce((count, result) => count + result.count, 0);
}

export async function createCampaign(ownerId: string, draft: CampaignDraft) {
	const start = new Date(draft.startDate);
	const deadline = new Date(start.getTime() + CAMPAIGN_DURATION_MS);

	const slug = `${
		draft.title
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '')
			.slice(0, 60) || 'campaign'
	}-${randomUUID().slice(0, 8)}`;

	return db.$transaction(async (tx) => {
		const approvedCampaigns = await tx.campaign.findMany({
			where: { ownerId, status: 'APPROVED', deletedAt: null },
			select: { createdAt: true, publishedAt: true, deadline: true }
		});
		const conflictsWithActiveCampaign = approvedCampaigns.some((campaign) => {
			const existingStart = campaign.publishedAt ?? campaign.createdAt;
			return campaignWindowsOverlap(start, deadline, existingStart, campaignEndDate(campaign));
		});
		if (conflictsWithActiveCampaign) throw new ActiveCampaignLimitError();

		return tx.campaign.create({
			data: {
				slug,
				title: draft.title,
				summary: draft.summary,
				body: draft.summary,
				goalAmountCents: draft.goalAmountCents,
				ownerId,
				// Moderation is switched off for now: campaigns publish straight away.
				// The CampaignReview table, `moderateCampaign` and the review UI are all
				// still in place, so flipping this back to 'PENDING_REVIEW' re-enables
				// the queue without a migration.
				status: 'APPROVED',
				publishedAt: start,
				deadline,
				members: {
					create: { userId: ownerId, role: 'OWNER', status: 'ACCEPTED' }
				}
			},
			select: { id: true, slug: true }
		});
	});
}

export interface PublishedCampaignDraft {
	title: string;
	summary: string;
	story: string;
	billAmountCents: number;
	ttlCoversCents: number;
	ownerMaxObligationCents: number;
	promiseAccepted: boolean;
	petName: string;
	petSpecies: string;
	petBreed?: string | null;
	/** An existing hospital id, or the literal "new" to create one from the fields below. */
	vetHospitalId: string;
	hospitalName?: string;
	hospitalCity?: string;
	ownerCity?: string | null;
	coverImageUrl?: string | null;
}

/**
 * Create a campaign that is live immediately (the owner-facing flow), together
 * with its primary pet, accepted promise to pay and, when asked, a new directory
 * hospital. One active campaign per owner is enforced inside the same transaction,
 * so two parallel submits cannot both publish.
 */
export async function createPublishedCampaign(ownerId: string, draft: PublishedCampaignDraft) {
	if (
		!draft.promiseAccepted ||
		draft.ttlCoversCents + draft.ownerMaxObligationCents !== draft.billAmountCents
	) {
		throw new ValidationError('Campaign cannot be published without an accepted Promise to Pay.');
	}

	const now = new Date();
	const slug = `${
		draft.title
			.toLowerCase()
			.replace(/[^a-z0-9]+/g, '-')
			.replace(/^-|-$/g, '')
			.slice(0, 60) || 'campaign'
	}-${randomUUID().slice(0, 8)}`;

	return db.$transaction(async (tx) => {
		const activeCampaign = await tx.campaign.findFirst({
			where: {
				ownerId,
				status: { in: ['DRAFT', 'PENDING_REVIEW', 'APPROVED', 'PAUSED'] },
				deletedAt: null
			},
			select: { id: true }
		});
		if (activeCampaign) throw new ActiveCampaignLimitError();

		let vetHospitalId: string;
		let resolvedHospitalName: string;
		if (draft.vetHospitalId === 'new') {
			const hospital = await tx.vetHospital.create({
				data: {
					name: draft.hospitalName ?? '',
					city: draft.hospitalCity || null,
					createdById: ownerId,
					isVerified: false
				},
				select: { id: true, name: true }
			});
			vetHospitalId = hospital.id;
			resolvedHospitalName = hospital.name;
		} else {
			const hospital = await tx.vetHospital.findFirst({
				where: { id: draft.vetHospitalId, deletedAt: null },
				select: { id: true, name: true }
			});
			if (!hospital) throw new CampaignNotFoundError(`Hospital ${draft.vetHospitalId} not found`);
			vetHospitalId = hospital.id;
			resolvedHospitalName = hospital.name;
		}

		const { ttlCoversText, ownerObligationText } = buildPromiseToPayTexts({
			billAmountCents: draft.billAmountCents,
			ttlCoversCents: draft.ttlCoversCents,
			ownerMaxObligationCents: draft.ownerMaxObligationCents,
			hospitalName: resolvedHospitalName
		});

		return tx.campaign.create({
			data: {
				slug,
				title: draft.title,
				summary: draft.summary,
				body: draft.story,
				coverImageUrl: draft.coverImageUrl ?? null,
				goalAmountCents: draft.ttlCoversCents,
				billAmountCents: draft.billAmountCents,
				ownerId,
				ownerCity: draft.ownerCity || null,
				vetHospitalId,
				status: 'APPROVED',
				visibility: 'PUBLIC',
				publishedAt: now,
				deadline: new Date(now.getTime() + CAMPAIGN_DURATION_MS),
				members: {
					create: { userId: ownerId, role: 'OWNER', status: 'ACCEPTED' }
				},
				promiseToPay: {
					create: {
						billAmountCents: draft.billAmountCents,
						ttlCoversCents: draft.ttlCoversCents,
						ownerMaxObligationCents: draft.ownerMaxObligationCents,
						ttlCoversText,
						ownerObligationText,
						accepted: true,
						acceptedAt: now,
						acceptedBy: ownerId,
						termsVersion: '2026-10'
					}
				},
				pets: {
					create: {
						role: 'PRIMARY',
						pet: {
							create: {
								name: draft.petName,
								species: draft.petSpecies,
								breed: draft.petBreed || null,
								ownerId
							}
						}
					}
				}
			}
		});
	});
}

export interface CampaignContentEdit {
	title: string;
	summary: string;
	body: string;
	ownerCity?: string | null;
	coverImageUrl?: string | null;
}

const EDITABLE_STATUSES = ['DRAFT', 'PENDING_REVIEW', 'APPROVED', 'PAUSED'];

/**
 * Edit an owned campaign's presentation fields. Ownership and editability are
 * part of the WHERE clause, so a single statement enforces both — the returned
 * count is 1 only when the caller really may edit that campaign.
 */
export async function updateCampaignContent(
	campaignId: string,
	ownerId: string,
	edit: CampaignContentEdit
) {
	return db.campaign.updateMany({
		where: {
			id: campaignId,
			ownerId,
			status: { in: EDITABLE_STATUSES },
			deletedAt: null
		},
		data: {
			title: edit.title,
			summary: edit.summary,
			body: edit.body,
			...(edit.ownerCity !== undefined ? { ownerCity: edit.ownerCity || null } : {}),
			coverImageUrl: edit.coverImageUrl || null
		}
	});
}

/**
 * Distinct supporters of a campaign: registered donors, plus named guests
 * deduplicated by name, plus every anonymous guest counted separately.
 */
export async function countCampaignDonors(campaignId: string) {
	const [members, namedGuests, anonymousGuestDonations] = await Promise.all([
		db.donation.groupBy({
			by: ['donorUserId'],
			where: { campaignId, status: 'COMPLETED', donorUserId: { not: null } }
		}),
		db.donation.findMany({
			where: {
				campaignId,
				status: 'COMPLETED',
				donorUserId: null,
				isAnonymous: false,
				donorName: { not: null }
			},
			distinct: ['donorName'],
			select: { donorName: true }
		}),
		db.donation.count({
			where: { campaignId, status: 'COMPLETED', donorUserId: null, isAnonymous: true }
		})
	]);

	return members.length + namedGuests.length + anonymousGuestDonations;
}

export const ACTIVE_CAMPAIGN_STATUSES = ['DRAFT', 'PENDING_REVIEW', 'APPROVED', 'PAUSED'] as const;

/**
 * The owner's one active (non-terminal) campaign with everything the dashboard
 * renders: primary pet, hospital, and recent supporter messages.
 */
export async function findActiveCampaignForOwner(ownerId: string) {
	return db.campaign.findFirst({
		where: {
			ownerId,
			status: { in: [...ACTIVE_CAMPAIGN_STATUSES] },
			deletedAt: null
		},
		orderBy: { createdAt: 'desc' },
		include: {
			vetHospital: { select: { id: true, name: true, city: true } },
			promiseToPay: {
				select: {
					id: true,
					billAmountCents: true,
					ttlCoversCents: true,
					ownerMaxObligationCents: true,
					ttlCoversText: true,
					ownerObligationText: true,
					accepted: true,
					acceptedAt: true,
					termsVersion: true
				}
			},
			pets: {
				where: { role: 'PRIMARY' },
				include: { pet: { select: { id: true, name: true, species: true, breed: true } } }
			},
			donations: {
				where: { status: 'COMPLETED', message: { not: null } },
				orderBy: { completedAt: 'desc' },
				take: 8,
				select: {
					id: true,
					amountCents: true,
					message: true,
					isMessagePrivate: true,
					isAnonymous: true,
					donorName: true,
					donorUser: { select: { name: true } },
					completedAt: true
				}
			}
		}
	});
}

/** Minimal hospital list for owner-facing pickers. */
export async function listHospitalOptions() {
	return db.vetHospital.findMany({
		where: { deletedAt: null },
		orderBy: [{ city: 'asc' }, { name: 'asc' }],
		select: { id: true, name: true, city: true }
	});
}

export async function findCampaign(slug: string, now = new Date()) {
	await closeExpiredCampaigns(now);

	const campaign = await db.campaign.findFirst({
		where: { slug, deletedAt: null },
		include: {
			owner: { select: { id: true, name: true } },
			_count: { select: { donations: { where: { status: 'COMPLETED' } } } }
		}
	});
	if (!campaign) return null;

	const state = getCampaignState(campaign, now);
	const publicOwner = projectPublicOwner({
		ownerName: campaign.owner.name,
		isOwnerAnonymous: campaign.isOwnerAnonymous,
		ownerDisplayName: campaign.ownerDisplayName,
		ownerCity: campaign.ownerCity
	});
	const safeCampaign = stripOwnerRelations(campaign);

	return {
		...safeCampaign,
		ownerName: publicOwner.ownerName,
		ownerCity: publicOwner.ownerCity,
		state,
		live: state === 'live',
		ended: state === 'ended',
		paused: state === 'paused',
		withdrawn: campaign.status === 'WITHDRAWN'
	};
}

export interface RecentDonorOptions {
	/** Owner views only: include messages the donor marked private. */
	includePrivateMessages?: boolean;
}

/**
 * Recent completed donations for one campaign. A message the donor marked
 * private is never returned unless `includePrivateMessages` is set, so public
 * pages cannot leak it.
 */
export async function listRecentDonors(
	campaignId: string,
	take = 10,
	options: RecentDonorOptions = {}
) {
	const includePrivate = options.includePrivateMessages === true;
	const donations = await db.donation.findMany({
		where: { campaignId, status: 'COMPLETED' },
		orderBy: { completedAt: 'desc' },
		take,
		select: {
			id: true,
			amountCents: true,
			donorName: true,
			isAnonymous: true,
			message: true,
			isMessagePrivate: true,
			createdAt: true,
			donorUser: { select: { name: true } }
		}
	});

	return donations.map((donation) => {
		const hidden = donation.isMessagePrivate && !includePrivate;
		return {
			id: donation.id,
			amountCents: donation.amountCents,
			name: donation.isAnonymous
				? 'Anonymous'
				: (donation.donorName ?? donation.donorUser?.name ?? 'Supporter'),
			message: hidden ? null : donation.message,
			messagePrivate: includePrivate && donation.isMessagePrivate && donation.message !== null,
			createdAt: donation.createdAt.toISOString()
		};
	});
}

// ---------- Public listing, totals and recent donors (read side) ----------

/** Campaigns that are approved, started and not yet 30 days old. */
export function liveCampaignWhere(now: Date): Prisma.CampaignWhereInput {
	const legacyCutoff = new Date(now.getTime() - CAMPAIGN_DURATION_MS);
	return {
		status: 'APPROVED',
		visibility: 'PUBLIC',
		deletedAt: null,
		AND: [
			{ OR: [{ publishedAt: { lte: now } }, { publishedAt: null, createdAt: { lte: now } }] },
			{
				OR: [
					{ deadline: { gt: now } },
					{
						deadline: null,
						OR: [
							{ publishedAt: { gt: legacyCutoff } },
							{ publishedAt: null, createdAt: { gt: legacyCutoff } }
						]
					}
				]
			}
		]
	};
}

/**
 * Every search word must match somewhere in the campaign: title, short
 * description, story, owner first name (or anonymous display name), city,
 * pet name, or veterinary hospital name. Never matches last names or addresses.
 */
export function campaignSearchWhere(query: string): Prisma.CampaignWhereInput[] {
	return searchTerms(query).map((term) => ({
		OR: [
			{ title: { contains: term } },
			{ summary: { contains: term } },
			{ body: { contains: term } },
			{
				AND: [
					{ isOwnerAnonymous: false },
					{ owner: { name: { startsWith: term } } },
					{ NOT: { owner: { name: { contains: '@' } } } }
				]
			},
			{
				AND: [
					{ isOwnerAnonymous: true },
					{ ownerDisplayName: { contains: term } },
					{ NOT: { ownerDisplayName: { contains: '@' } } }
				]
			},
			{ AND: [{ ownerCity: { contains: term } }, { NOT: { ownerCity: { contains: '@' } } }] },
			{ pets: { some: { pet: { name: { contains: term } } } } },
			{ vetHospital: { name: { contains: term } } }
		]
	}));
}

/**
 * Public campaign list: live and ended campaigns, newest first.
 * Pass `query` to filter by search words.
 */
export async function listPublicCampaigns(now = new Date(), take = 50, query = '') {
	await closeExpiredCampaigns(now);

	const terms = searchTerms(query).map((term) => term.toLowerCase());

	const campaigns = await db.campaign.findMany({
		where: {
			visibility: 'PUBLIC',
			deletedAt: null,
			OR: [{ status: 'CLOSED' }, liveCampaignWhere(now)],
			AND: campaignSearchWhere(query)
		},
		orderBy: { createdAt: 'desc' },
		...(terms.length === 0 ? { take } : {}),
		include: {
			owner: { select: { name: true } },
			vetHospital: { select: { name: true } },
			pets: { select: { pet: { select: { name: true } } } },
			_count: { select: { donations: { where: { status: 'COMPLETED' } } } }
		}
	});

	const filtered =
		terms.length === 0
			? campaigns
			: campaigns.filter((campaign) => {
					const searchableOwner = projectSearchableOwner({
						ownerName: campaign.owner.name,
						isOwnerAnonymous: campaign.isOwnerAnonymous,
						ownerDisplayName: campaign.ownerDisplayName,
						ownerCity: campaign.ownerCity
					});
					const haystack = [
						campaign.title,
						campaign.summary ?? '',
						campaign.body,
						searchableOwner.ownerName ?? '',
						searchableOwner.ownerCity ?? '',
						campaign.vetHospital?.name ?? '',
						...campaign.pets.map((p) => p.pet.name)
					].map((value) => value.toLowerCase());

					return terms.every((term) => haystack.some((value) => value.includes(term)));
				});

	return filtered.slice(0, take).map((campaign) => {
		const publicOwner = projectPublicOwner({
			ownerName: campaign.owner.name,
			isOwnerAnonymous: campaign.isOwnerAnonymous,
			ownerDisplayName: campaign.ownerDisplayName,
			ownerCity: campaign.ownerCity
		});
		return {
			id: campaign.id,
			slug: campaign.slug,
			title: campaign.title,
			summary: campaign.summary ?? campaign.body,
			status: getCampaignState(campaign, now) === 'ended' ? ('ended' as const) : ('live' as const),
			startDate: campaignStartDate(campaign).toISOString(),
			endDate: campaignEndDate(campaign).toISOString(),
			goalCents: campaign.goalAmountCents ?? 0,
			raisedCents: campaign.raisedCents,
			donorCount: campaign._count.donations,
			ownerName: publicOwner.ownerName,
			ownerCity: publicOwner.ownerCity
		};
	});
}

/** Totals across live campaigns, from COMPLETED donations only. */
export async function getPlatformTotals(now = new Date()) {
	const where = liveCampaignWhere(now);
	const [liveCampaigns, donations] = await Promise.all([
		db.campaign.count({ where }),
		db.donation.aggregate({
			where: { status: 'COMPLETED', campaign: where },
			_sum: { amountCents: true },
			_count: { _all: true }
		})
	]);
	return {
		liveCampaigns,
		raisedCents: donations._sum.amountCents ?? 0,
		donations: donations._count._all
	};
}

/** Most recent completed donations across public campaigns (anonymity respected). */
export async function listRecentPublicDonors(take = 10) {
	const donations = await db.donation.findMany({
		where: {
			status: 'COMPLETED',
			campaign: { visibility: 'PUBLIC', status: { in: ['APPROVED', 'CLOSED'] }, deletedAt: null }
		},
		orderBy: { completedAt: 'desc' },
		take,
		select: {
			id: true,
			amountCents: true,
			donorName: true,
			isAnonymous: true,
			createdAt: true,
			donorUser: { select: { name: true } },
			campaign: { select: { slug: true, title: true } }
		}
	});

	return donations.map((donation) => ({
		id: donation.id,
		name: donation.isAnonymous
			? 'Anonymous'
			: (donation.donorName ?? donation.donorUser?.name ?? 'Supporter'),
		amountCents: donation.amountCents,
		campaignTitle: donation.campaign.title,
		slug: donation.campaign.slug,
		createdAt: donation.createdAt.toISOString()
	}));
}

/**
 * Every live campaign with the owner, hospital, promise-to-pay flag and donation
 * count attached. Used by the developer bench and available for any future
 * moderation/admin listing that needs the same shape.
 */
export async function listCampaignOverview() {
	return db.campaign.findMany({
		where: { deletedAt: null },
		orderBy: { createdAt: 'desc' },
		include: {
			owner: { select: { id: true, name: true } },
			vetHospital: { select: { name: true, postalCode: true } },
			promiseToPay: { select: { accepted: true } },
			_count: { select: { donations: true } }
		}
	});
}

/** The cached raised total and slug for one campaign, for post-write reporting. */
export async function getCampaignTotals(campaignId: string) {
	return db.campaign.findUnique({
		where: { id: campaignId },
		select: { raisedCents: true, slug: true }
	});
}
