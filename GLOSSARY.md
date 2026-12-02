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

**Kildebillede** (`sourceImage`) – det billede, et genereret billede laves ud fra: ét af produktets billeder i Shopify eller et billede uploadet fra brugerens enhed.
*Undgå:* originalbillede, grundbillede, inputbillede

**Livsstilsbillede** (`lifestyleImage`) – et billede, der viser produktet i brug eller i et miljø. Tøj og accessories vises på en AI-model. I appen: "Lifestyle".
*Undgå:* stemningsbillede, lifestyle-billede

**Modelbillede** (`onModel`) – et billede af tøj eller accessories på en AI-model på en neutral, ensfarvet baggrund, ligesom et packshot. I appen: "On model".
*Undgå:* studiebillede

**Packshot** (`packshot`) – et billede af produktet alene på en neutral baggrund.
*Undgå:* produktbillede (dækker alle billedtyper), studiebillede

**Referencebillede** (`referenceImage`) – ét billede fra butikken, som billedmodellen bruger som inspiration til baggrunden.
*Undgå:* inspirationsbillede, guidance image, eksempelbillede

**Lifestyle style** (`lifestyleStyle`) – en færdig stil, butikken vælger i Indstillinger (fx "Scandinavian minimal"). Den bestemmer prompten til livsstilsbilleder og, for tøj, scene og pose. Teksterne ligger i koden, ikke hos butikken.
*Undgå:* preset, tema, stilprofil

**Visual tone of voice** (`visualToneOfVoice`) – butikkens egen beskrivelse af, hvordan dens livsstilsbilleder skal se ud. Med en lifestyle style lægges den oven i stilens prompt; uden en er den hele prompten.
*Undgå:* tone of voice (det er Instants tekst-tone), stilprofil, brand style

**Farveafvigelse** (`colorDifference`) – hvor meget produktets gennemsnitsfarve i et genereret billede afviger fra kildebilledet, målt i CIEDE2000. Over grænsen får billedet en advarsel på godkendelseskortet. I appen: "Colour may differ".
*Undgå:* farvefejl, farvedrift
