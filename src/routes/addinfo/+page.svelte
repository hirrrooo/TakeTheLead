<script lang="ts">
	import { resolve } from '$app/paths';
	import { ArrowLeft, BadgeCheck, CalendarDays, Info, Stethoscope } from '@lucide/svelte';
	import { Button } from '$lib/components/ui/button';
	import {
		Card,
		CardContent,
		CardDescription,
		CardHeader,
		CardTitle
	} from '$lib/components/ui/card';
</script>

<svelte:head>
	<title>Additional Information | Take the Lead</title>
	<meta
		name="description"
		content="Additional Information about Take the Lead: the veterinarians who have approved working with us again, plus our fundraisers and events."
	/>
</svelte:head>

<main class="mx-auto flex w-full max-w-5xl flex-col gap-10 px-6 py-10 md:py-14">
	<header class="flex flex-col items-center gap-3 text-center">
		<span
			class="flex size-12 items-center justify-center rounded-full bg-primary/10 text-primary"
			aria-hidden="true"
		>
			<Info class="size-6" />
		</span>
		<h1>Additional Information</h1>
		<p class="max-w-2xl text-balance text-muted-foreground">
			The extra pieces of Take the Lead that don’t fit anywhere else — the veterinary partners
			behind our campaigns, and the fundraisers and events we take part in.
		</p>
		<span
			class="inline-flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/5 px-3 py-1 text-xs font-semibold tracking-wide text-primary uppercase"
		>
			<CalendarDays class="size-3.5" aria-hidden="true" />
			Coming soon
		</span>
	</header>

	<section class="flex flex-col gap-6" aria-labelledby="additional-info-heading">
		<h2 id="additional-info-heading" class="text-center">What You’ll Find Here</h2>
		<div class="grid gap-6 md:grid-cols-2">
			<Card
				class="h-full border-primary/30 bg-primary/5 text-center"
				aria-labelledby="vet-partners-heading"
			>
				<CardHeader>
					<span
						class="mx-auto mb-1 flex size-11 items-center justify-center rounded-full bg-background text-primary"
						aria-hidden="true"
					>
						<Stethoscope class="size-6" />
					</span>
					<CardTitle id="vet-partners-heading" class="text-2xl">Veterinary Partners</CardTitle>
					<CardDescription class="mt-2">Veterinarians who have worked with us</CardDescription>
				</CardHeader>
				<CardContent>
					<p class="mx-auto max-w-3xl leading-relaxed text-balance">
						The Additional Information page will include veterinarians what have worked with Take
						The Lead and have supplied their approval to work with us again.
					</p>
					<p
						class="mx-auto mt-4 flex max-w-3xl items-center justify-center gap-2 rounded-lg border-l-4 border-primary/40 bg-background/60 px-3 py-2 text-sm leading-relaxed font-medium"
					>
						<BadgeCheck class="size-4 shrink-0 text-primary" aria-hidden="true" />
						A listing only appears once that office has approved working with us again.
					</p>
				</CardContent>
			</Card>

			<Card
				class="h-full border-primary/30 bg-primary/5 text-center"
				aria-labelledby="events-heading"
			>
				<CardHeader>
					<span
						class="mx-auto mb-1 flex size-11 items-center justify-center rounded-full bg-background text-primary"
						aria-hidden="true"
					>
						<CalendarDays class="size-6" />
					</span>
					<CardTitle id="events-heading" class="text-2xl">Fundraisers and Events</CardTitle>
					<CardDescription class="mt-2">Take the Lead news and happenings</CardDescription>
				</CardHeader>
				<CardContent>
					<p class="mx-auto max-w-3xl leading-relaxed text-balance">
						Additional Information will include Take The Lead relevant information such as
						fundraisers and events. Stay tuned!
					</p>
					<p
						class="mx-auto mt-4 flex max-w-3xl items-center justify-center gap-2 rounded-lg border-l-4 border-primary/40 bg-background/60 px-3 py-2 text-sm leading-relaxed font-medium"
					>
						<Info class="size-4 shrink-0 text-primary" aria-hidden="true" />
						This page is a placeholder — the details land here as they are confirmed.
					</p>
				</CardContent>
			</Card>
		</div>
	</section>

	<div class="flex flex-wrap justify-center gap-3">
		<Button href={resolve('/homepage')} class="gap-2">
			<ArrowLeft class="size-4" aria-hidden="true" />
			Back to home
		</Button>
		<Button variant="outline" href={resolve('/campaign')}>Browse campaigns</Button>
	</div>
</main>
