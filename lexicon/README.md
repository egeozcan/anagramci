# Which words take endings, and how

`<word list id>.txt` belongs to the word list of the same name in `word-lists/`. It is what lets the app
suggest *renkli* for *renk* and *kitabım* for *kitap* (rules in `src/suffixes.ts`). Words that aren't in it
get no endings, and a word list without such a file gets none at all.

One word per line, separated by tabs: the word, its flags, how well known it is (0 = hardly ever seen in print … 9 =
everyday), and how often each of its forms is seen, a digit for each ending in the order of `endingsOf` in
`src/suffixes.ts` (zeros at the end left out). A word can have several lines (`yemek`: food, to eat).

| Flag | Meaning | Example |
|---|---|---|
| `n` `a` `v` | noun, adjective, verb | |
| `s` | its last letter softens before a vowel | kitap → kitabı |
| `d` | drops its last vowel before a vowel | burun → burnu |
| `g` | doubles its last letter before a vowel | hak → hakkı |
| `f` | takes front vowels in spite of its own | saat → saati |
| `p` | has a possessive ending already | zeytinyağı → zeytinyağını |
| `l` | no plural | mürettebat |
| `i` | verb: aorist with ı/i/u/ü | gelir (not geler) |
| `x` | said of things only: no "I", "you", "we" | belirtilmek |
| `o` | takes endings, but not freely: only those seen in print | kadar, mümkün, iki |
| `-` | takes no endings, so is not taken for a form of a less known word | ama, gibi |
| `=` | takes no endings, and is never taken for a form of another word (set by hand) | hatta, acaba |
| `u` | sources disagree on the form before a vowel: no endings with one | blok |

## Rebuilding

The file is generated. To change a word, edit the lists at the top of `scripts/build-lexicon.ts`; after
adding, removing or moving an ending in `src/suffixes.ts` the digits need rebuilding too:

```bash
pip download zeyrek==1.1.0 --no-deps -d zeyrek && unzip zeyrek/*.whl -d zeyrek
bun run scripts/build-lexicon.ts zeyrek/zeyrek/resources/tr
```

## Source and licence

Derived from the dictionary (`master-dictionary.dict`) and word frequencies (`lm-unigram.gz`) of
[Zemberek-NLP](https://github.com/ahmetaa/zemberek-nlp) by Ahmet A. Akın and Mehmet D. Akın, as distributed with
[zeyrek](https://pypi.org/project/zeyrek/) 1.1.0. Copyright 2018 Ahmet A. Akın, Mehmet D. Akın. Licensed under the
Apache License 2.0 (`LICENSE-Apache-2.0.txt`); the file here is under the same licence.

Changes: reduced to the words of the word list, attributes turned into the flags above, regular derivations added,
some entries corrected or dropped, frequencies turned into the levels 0–9 of words and forms.
