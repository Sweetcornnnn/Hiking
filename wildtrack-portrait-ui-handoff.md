# WildTrack Portrait UI Handoff

## Scope

This is **UI-only** work. Claude must make WildTrack look and fit correctly in
portrait without changing functions, navigation, state, stores, services, APIs,
types, hooks, data handling, discovery behavior, or business rules.

Only layout/style code may change: flex direction, widths/heights, padding/margins,
wrapping, card arrangement, scrolling, alignment, text/image sizing, and modal or
sheet presentation. Keep route wrappers and supporting logic unchanged.

The app is intended to be portrait-only. `Saka/app.json` should already use portrait
orientation; native Android configuration may also set portrait.

## Files to send to Claude

Send these UI files initially:

- `Saka/src/screens/wildtrack/WildTrack.tsx`
- `Saka/src/screens/wildtrack/FeaturedSpecies.tsx`
- `Saka/src/screens/wildtrack/SpeciesSearch.tsx`
- `Saka/src/screens/wildtrack/Discoveries.tsx`
- `Saka/src/components/wildtrack/ProgressCard.tsx`
- `Saka/src/components/wildtrack/SpeciesCard.tsx`
- `Saka/src/components/wildtrack/SpeciesCarousel.tsx`
- `Saka/src/components/wildtrack/SpeciesGallery.tsx`
- `Saka/src/components/wildtrack/TaxonomyTree.tsx`
- `Saka/src/components/wildtrack/ObservationTimeline.tsx`
- `Saka/src/components/Toast.tsx`
- `Saka/src/components/ModalScrim.tsx`
- `Saka/src/components/TutorialModal.tsx`
- `Saka/src/theme/appTheme.ts`
- `Saka/src/theme/designTokens.ts`

Do not send route wrappers, stores, services, hooks, or data files unless Claude
specifically needs an existing prop/type to understand the UI.

Optional orientation/context files:

- `Saka/app.json`
- `Saka/android/app/src/main/AndroidManifest.xml`

## Claude prompt

Make only the portrait/UI presentation changes described or included in this
handoff. Do not change functions, navigation, state, stores, services, APIs, hooks,
data handling, business rules, or TypeScript behavior.

Preserve existing components and interactions. Use the supplied theme and existing
UI patterns. Keep edits surgical and report every changed file and the visual-only
change made. Do not add/remove routes or rewrite logic. Validate that imports/types
and existing behavior remain intact.

The app is portrait-only. Do not introduce or preserve landscape-specific layouts
as the primary mobile presentation.

## Security note

The Google Maps and weather API keys in `Saka/app.json` should be reviewed before
sharing or publishing the file. If the repository is public or the file has been
shared widely, replace both keys and restrict the Maps key to the app's package name
and bundle ID in Google Cloud.
