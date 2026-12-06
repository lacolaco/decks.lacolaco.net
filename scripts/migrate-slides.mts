import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import type { Deck, DeckSource } from '../src/data/deck.ts';

interface LegacySlideItem {
  date: string;
  title: string;
  url: string;
  description?: string;
}

const DEFAULT_SOURCE_PATH =
  '/private/tmp/claude-501/-Users-lacolaco-works-ai-home/274f2d64-5418-40c3-9924-3d51ce5ef9c9/scratchpad/proto/slides.ts';
const OUTPUT_PATH = resolve(import.meta.dirname, '../src/data/decks.ts');

const CROCKFORD_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';

const RESOURCE_KEYS_BY_PRESENTATION_ID: Record<string, string> = {
  '1lJ-4kesn8L0SnIJp1Ga69NXTI5Hc95ZaCwfns0PYfhw': '0-b0IY1EbZVyoSESDxc1THDQ',
  '1FGKIQqS2c55rO5JxfSbQyP7aVmlLLLBpZ7orvAmdXHQ': '0-IzQDRO5GGtJR00_SFOFQQA',
};

const SLUGS_BY_SOURCE_ID: Record<string, string> = {
  '1nlYpJ3cgt1LEUNnyGZCfHTt_AGfWHplQZCQpfvjOqHE': 'why-write-tests',
  '15lW3OWzULxR76KboycYViW6ExCfvo9pfDK5w1uEqpJM': 'whats-new-in-angular-2026',
  '2PACX-1vSuTOMT21i3AsVT0xiy9wZV1h2ZytSbFKjEFzcslLvmv2sHQ2VNgPRGXiEQid32557D1wxlB_XmlIpT':
    'when-to-write-tests',
  '1m4LC8U5qlOPXg8YRSycCxGa8dD_hd4kuqcoN8gOhYKw': 'whats-new-in-angular-2025',
  '1c7fYqn7-v3hnbKtmwXHbvwuCs6cNq_ThLKVDZ7rvbA0': 'signals-and-observables',
  '1KHDb3hSdnkU2_ov5lXt-uYz9C33BGZgT1J5CB5AlsUY': 'angular-signals-now',
  '1Jz_4qbSWde1_lSNAKyTJPXcqo47jm8rx9alqhHuA_rg': 'angular-and-google-web-dev',
  '1oiK5Oz1xgoZk_LmEJHdVvutMd9DX8Tc4uCi4DIi-cgo': 'state-of-angular-2024',
  '1lJ-4kesn8L0SnIJp1Ga69NXTI5Hc95ZaCwfns0PYfhw': 'type-safety-in-angular',
  '1eKWv-GXlidJddxRqG9bd9eFov62PlFwmX4JGbgFCdq8': 'new-in-angular-2024-spring',
  '1Ls3e0_h49B7L1jNB-YmvdyLHg1yNEpElXt78JG95MCQ': 'five-recommended-books-for-engineers',
  '1FGKIQqS2c55rO5JxfSbQyP7aVmlLLLBpZ7orvAmdXHQ': 'new-in-angular-2023-winter',
  '1j6sEAs0LF5jPXs_mHxvPreqK-lxEL3OxvQAFyXmxbZc': 'intro-to-testing-library',
  '1he5GdEsNVkXq-Cq_aT5EGIim9B12L-SozdD9dDJJhss': 'what-are-signals',
  '2PACX-1vRI8Y64QSxw7obQQ_B6Zztyf6NvumARR2t6rWDLpipqcXfBeSssi63dsut3PUCQyUeLj6chqlO7ODOT':
    'standalone-based-angular-app',
  '2PACX-1vRoUA8Kp4aHmMJgXoqU4IsU63BMuoAOYCQ6OlYAD2LRnnGFfXAwugT-ZwwYJk4qYrlbUugFmWB6KZxX':
    'angular-app-architecture-trends',
  '2PACX-1vQtOlwWBsVNtCIAcLSpRmTiXRLBNz9dbaQ_R3TE2kGAYQgiTrCffv-aEJi915_NVo2l9RjjyE6d_fg7':
    'angular-custom-elements',
  '2PACX-1vSZIObOlwljF4oqg9rPayz4jj1v4pnsyiifrfVayBggGNkDeGFObt7ARpfQnyB8r5WM4nNXEvlYPod3':
    'whats-new-in-angular-2022',
  '2PACX-1vQA-H3OOi6dJSry1N8en-yxNeEQZwoNIc9oPsDvld8NF1RvXhftlVSBuCCmvcRe5rsk1sVrIIjP6ghj':
    'angular-typed-forms-api',
  '2PACX-1vTUL1dp7GEUJelk7u3Y1KBqapGMN_ITxX4ky8vDRi3JFwj10F0DfdWkEn1imsr83jX9YhtjZKkQkHSD':
    'state-of-angular-2021-winter',
  '2PACX-1vSXujLCKb7-J98AkrWtM7omFEYHDkFeXRVnfgyb3-QSfPR-LPbLuKoZ59MgtsUoOiMoleqALWQOv-xH':
    'value-of-frontend-engineers',
  '2PACX-1vRA9z493Pp9XPpHHJjGuqJSX-Uc4djjybcAltrFlXRX-oqoi6WfBJR2vf8nRQ5qLk2r5aaqGnof-M7T':
    'clover-angular-universal',
  '2PACX-1vTmO1QaOwjJkurK1ehL2OyVc9lUScAvY_RQoIYlMuyYZ0DdOTB-68uB9XDbujWRSFdwpdq1BvIgCYE1':
    'angular-present-and-future-2020',
  '1oAVy-bmG9EzHdiLH0f6G9LqXLihGIj8EF0jlgPsF8Fk': 'angular-now-2020',
  '2PACX-1vTO9Fz3ZTKiWdFKKBX0sBafllE5SYND71j-gXpN0j-w3iAlCgyOvn-Lw4yJ4_JQkIFGpedtI0LGPG-l':
    'angular-apps-and-performance',
  '2PACX-1vQqaDZLnSTHZWlQ-SBljyKY_Q5_jCQYG8t5nx3-b5nYjld8q9J9haaYVUnioETVvG9padqOF9AXW9r3':
    'perspective-of-angular-2020',
  '2PACX-1vTRtOIkEWCCSJyuA0ai4_y1bJdEvmoc_gnjOKxU1V5iBA3n7RZXTPdr0_r6Cz8dZAogkH8eyGPpmMF4':
    'angularconnect-2019-report',
  '2PACX-1vSMnCsvEfSBjfcIVU7nUCOar61JH4HVxPOQwGCLzUQT4csqI71poVCNkKbFHCyjzSGdAgMKUUDBTqfh':
    'gradual-angularjs-migration-web-components',
  '2PACX-1vQXwt3uiI7Z-o5BHvZGq9C5n0czBrA5UgktnzS0dCj3IeZmKziZJdIPOldT23OlqrA7Njol35bStwLb':
    'angular-in-production',
  '2PACX-1vRfAA6JhQ-oPl_nKBSFHhDhkBrPcNHVu3OKZOEsfpHQ6FXZV1X_b3A50Hwx7_O1o6gA4WJSa_Y6E7aU':
    'upgrade-angular-to-v8',
  '2PACX-1vRHm-WmKwGP8-U17euwrD6kiwzm65afZXPg1i71CgpOqh5jFjJD3w9_OI9ToD5u8py7D9rqRu8uQWaI':
    'ng-conf-2019-in-30min',
  '2PACX-1vSIChyz3d1BpxfNlhH9VIcOMG4VsRm1voO3gGaqjszrSKAJ5AG1iVRswxbC4fPHMm9a2Ug2ZmDcKp8M':
    'angular-japan-user-group',
  '2PACX-1vTtm1u1Xgu4gNaVUA_hljHHO6b9ifnDUCz-OshEiDutEyiQzYn9pojorhFAifDEvyiKH_aHpmJRY51t':
    'angular-next-steps',
  '2PACX-1vTblr3w5uWak6J-waqOgDC4t3dnrNpX84mwR5zOIiTvkJU9gkhCaX7sKMjglRiZytT1mxldhgraayfm':
    'practice-for-reactive-angular',
  '2PACX-1vRXfgnXlYSQ5Q3ImC1DQoub0L_5NUrha9yW3MLcDnFbn1A-mdEXZF11wzzadDF2yKoUnroZ46tMwUl3':
    'web-in-2019-whats-coming',
  '2PACX-1vSIWlbBouftxjvC_pS1QPCBh13xVgwgLfraLCTCpf-1LR2RoQAZvH2so3de7hcA976aM5PsY6SyY8Ir':
    'type-safe-graphql-apollo-typescript',
  '2PACX-1vQiG0WN8gJpagywOe4XKiffeyJqbufN3Avj9O-G_Km_LCjkBhoPiMBSAtBitLkgt0M5fcq2IjFTZCju':
    'tooling-in-angular',
  '2PACX-1vSoUgAHOB2kr12FvhAJS_D2MJYHYnBfoGraGfKYO6blv-_TSKwzYh1c6zDVdahIGO_iLq51iYDgg7L0':
    'guide-for-type-safe-angular',
};

function generateUlid(timestampMs: number): string {
  let time = timestampMs;
  const timeChars = new Array<string>(10);
  for (let i = 9; i >= 0; i--) {
    timeChars[i] = CROCKFORD_ALPHABET[time % 32];
    time = Math.floor(time / 32);
  }

  const random = randomBytes(10);
  let bitBuffer = 0;
  let bitCount = 0;
  const randomChars: string[] = [];
  for (const byte of random) {
    bitBuffer = (bitBuffer << 8) | byte;
    bitCount += 8;
    while (bitCount >= 5) {
      bitCount -= 5;
      randomChars.push(CROCKFORD_ALPHABET[(bitBuffer >> bitCount) & 31]);
    }
  }

  return `${timeChars.join('')}${randomChars.join('')}`;
}

function parseGoogleSlidesSource(url: string): { source: DeckSource; sourceId: string } | null {
  const publishedMatch = /^https:\/\/docs\.google\.com\/presentation\/d\/e\/([^/]+)/.exec(url);
  if (publishedMatch) {
    const publishedId = publishedMatch[1];
    return {
      source: { kind: 'google-slides-published', publishedId },
      sourceId: publishedId,
    };
  }

  const standardMatch = /^https:\/\/docs\.google\.com\/presentation\/d\/([^/]+)/.exec(url);
  if (standardMatch) {
    const presentationId = standardMatch[1];
    const resourceKey = RESOURCE_KEYS_BY_PRESENTATION_ID[presentationId];
    return {
      source: resourceKey
        ? { kind: 'google-slides', presentationId, resourceKey }
        : { kind: 'google-slides', presentationId },
      sourceId: presentationId,
    };
  }

  return null;
}

async function loadLegacySlides(sourcePath: string): Promise<readonly LegacySlideItem[]> {
  const raw = await readFile(sourcePath, 'utf8');
  const js = stripTypeScriptTypes(raw);
  const dataUrl = `data:text/javascript;base64,${Buffer.from(js, 'utf8').toString('base64')}`;
  const mod = (await import(dataUrl)) as { default: readonly LegacySlideItem[] };
  return mod.default;
}

async function main(): Promise<void> {
  const sourcePath = process.argv[2] ?? DEFAULT_SOURCE_PATH;
  const legacySlides = await loadLegacySlides(sourcePath);

  const decks: Deck[] = [];
  const usedUrlIds = new Set<string>();

  for (const entry of legacySlides) {
    const parsed = parseGoogleSlidesSource(entry.url);
    if (!parsed) {
      continue;
    }

    const slug = SLUGS_BY_SOURCE_ID[parsed.sourceId];
    if (!slug) {
      throw new Error(`Missing slug mapping for source id ${parsed.sourceId} (${entry.title})`);
    }

    const publishedAt = `${entry.date}T00:00:00+09:00`;
    const timestamp = Date.parse(publishedAt);
    if (!Number.isFinite(timestamp)) {
      throw new Error(`Invalid date for "${entry.title}": ${entry.date}`);
    }

    let id = generateUlid(timestamp);
    while (usedUrlIds.has(id.slice(-8).toLowerCase())) {
      id = generateUlid(timestamp);
    }
    usedUrlIds.add(id.slice(-8).toLowerCase());

    decks.push({
      id,
      slug,
      title: entry.title,
      publishedAt,
      source: parsed.source,
    });
  }

  const fileContent = `import type { Deck } from './deck';

export const DECKS: readonly Deck[] = ${JSON.stringify(decks, null, 2)} as const;
`;

  await writeFile(OUTPUT_PATH, fileContent, 'utf8');
  console.log(`Generated ${decks.length} decks in ${OUTPUT_PATH}`);
}

main().catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
