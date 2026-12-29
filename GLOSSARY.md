# Ordliste

Faste begreber i projektet. Brug de samme ord i kode, UI, Jira, rapporten og samtaler med Instant.

- Rapporten og Jira bruger det danske ord. Koden og UI'et bruger det engelske navn (se `project-conventions`).
- Kun begreber fra domænet, ingen tekniske løsninger. Beslutninger står i "Overvejelser og valg" i Drive.
- Nye begreber foreslås med skillen `grill-med-docs` eller i en pull request.

## Format

```
**<Dansk begreb>** (`englishName`) – definition i én sætning.
*Undgå:* <ord vi ikke bruger om det>
```

## Begreber

**Kildebillede** (`sourceImage`) – det billede, et genereret billede laves ud fra: ét af produktets billeder i Instant eller et billede uploadet fra brugerens enhed.
*Undgå:* originalbillede, grundbillede, inputbillede

**Fokusområde** (`crop`, UI: "focus area") – den del af kildebilledet, brugeren har markeret med en ramme, og som AI'en ser på, når den genererer. Kildebilledet selv ændres ikke.
*Undgå:* referenceområde, beskæring, beskåret, udsnit, crop-billede (brugertest viste, at "beskæring" fik brugerne til at tro, at produktbilledet blev ændret)

**Livsstilsbillede** (`lifestyleImage`) – et billede, der viser produktet i brug eller i et miljø. Tøj og accessories vises på en AI-model. I appen: "Lifestyle".
*Undgå:* stemningsbillede, lifestyle-billede

**Modelbillede** (`onModel`) – et billede af tøj eller accessories på en AI-model på en neutral, ensfarvet baggrund, ligesom et packshot. I appen: "On model".
*Undgå:* studiebillede

**Opskaleret billede** (`upscale`) – et af produktets billeder fra Shopify, gjort større med AI uden at blive ændret ellers, så det når kravet på 500 × 500 px. I appen: "Upscale".
*Undgå:* forstørret billede, HD-billede

**Model** (`modelGender`, UI: "Model") – den AI-model, et modelbillede eller et livsstilsbillede af tøj og accessories viser produktet på: en kvinde eller en mand, altid den samme person for hvert køn. Vælger brugeren ikke, bliver det kvinden.
*Undgå:* mannequin, person, avatar

**Packshot** (`packshot`) – et billede af produktet alene på en neutral baggrund.
*Undgå:* produktbillede (dækker alle billedtyper), studiebillede

**Billedtype i Instant** (`image_type`, i Instant: "Image type") – feltet på et billede i Instant, der siger hvilken slags billede det er: "Packshot", "On model studio" (modelbillede), "On model lifestyle" (livsstilsbillede af tøj og accessories) eller "Lifestyle" (livsstilsbillede af andet). Et opskaleret billede får kildebilledets billedtype.
*Undgå:* billedtag, kategori

**Referencebillede** (`referenceImage`) – ét billede fra butikken, som billedmodellen bruger som inspiration til baggrunden.
*Undgå:* inspirationsbillede, guidance image, eksempelbillede

**Lifestyle style** (`lifestyleStyle`) – en færdig stil, butikken vælger i Indstillinger (fx "Scandinavian minimal"). Den bestemmer prompten til livsstilsbilleder og, for tøj, scene og pose. Teksterne ligger i koden, ikke hos butikken.
*Undgå:* preset, tema, stilprofil

**Visual tone of voice** (`visualToneOfVoice`) – butikkens egen beskrivelse af, hvordan dens livsstilsbilleder skal se ud. Med en lifestyle style lægges den oven i stilens prompt; uden en er den hele prompten.
*Undgå:* tone of voice (det er Instants tekst-tone), stilprofil, brand style

**Billedtjek** (`imageCheck`) – de fakta om et produkts billeder (størrelse, filstørrelse, billedtype, alt-tekst, rækkefølge, og om billedet er ensfarvet), som billedkravene vurderes ud fra. Gemmes ved synkronisering, og når produktsiden vises.
*Undgå:* scanning, analyse

**Ensfarvet billede** (`isSingleColor`, UI: "Only one color") – et billede, der kun er én flade i én farve, fx en farveprøve uploadet som variantbillede. Google afviser produktet. Appen finder det ved at måle, hvor lidt billedets farver varierer, ikke ved at se på billedet.
*Undgå:* farveprøve (det er kun den typiske årsag), swatch, tomt billede

**Synkronisering** (`sync`) – når brugeren trykker "Sync with Instant", og appen tjekker billederne på de produkter, der er nye eller har ændrede billeder i Instant.
*Undgå:* import, opdatering

**Afventer godkendelse** (`awaitingApproval`, UI: "waiting for approval") – det, godkendelsessiden viser: et genereret billede, der er en kladde eller godkendt men endnu ikke i Instant (uploades nu, eller uploaden fejlede), og et alt-tekstforslag, der er en kladde. Intet sendes til butikken eller feeds, før brugeren godkender.
*Undgå:* pending, ventende kladde (en kladde er kun én af tilstandene)

**Alt-tekstforslag** (`altTextSuggestion`, UI: "alt text") – en alt-tekst, som Instants AI har foreslået til et af produktets billeder, og som venter på godkendelsessiden. Først når brugeren godkender den, gemmes den i Instant og nomineres til Review.
*Undgå:* alt-tekstkladde, AI-alt-tekst (forslaget er ikke gemt i Instant, før det godkendes)

**Billedstatus** (`imageStatus`, UI: "Image status") – hvor godt et produkts billeder opfylder billedkravene: "Must fix", "Needs attention", "Not checked" (aldrig synkroniseret), "Not fully checked" (billed- eller filstørrelse mangler, så mindst ét krav ikke kan tjekkes, heller ikke ved ny sync) eller "OK". Vises som badge i produktlisten og bruges som filter.
*Undgå:* status (alene), issues, fejl/advarsel, "does not meet requirements" (brugertest viste, at "Status" blev forvekslet med butiksstatus)

**Butiksstatus** (`shopStatus`, UI: "Shop status") – produktets status i butikken, som Instant har den: Active, Draft, Archived eller Unlisted. På produktet hedder feltet `status`, fordi det er Instants navn.
*Undgå:* status (alene), produktstatus

**Regelkatalog** (`IMAGE_RULES`) – den samlede liste over regler, som et produkts billeder vurderes ud fra, hver med kilde og dato for, hvornår den sidst blev tjekket.
*Undgå:* kravkatalog, kravliste