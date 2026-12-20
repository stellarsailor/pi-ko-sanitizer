# pi-ko-sanitizer

[English](README.md) · [한국어](README-ko.md) · [日本語](README-ja.md) · [简体中文](README-zh-CN.md) · **Français** · [Español](README-es.md) · [Português (Brasil)](README-pt-BR.md)

Une extension [Pi](https://pi.dev) qui remplace les mots chinois et japonais égarés dans des réponses en coréen par du coréen naturel. Il s'agit d'un post-traitement, pas d'un traducteur ni d'une liste noire de caractères.

```
문서에 使用된 용어를 확인하세요 → 문서에 사용된 용어를 확인하세요
표의 页面을 열어 주세요 → 표의 페이지를 열어 주세요
```

## Installation

Nécessite Node.js 22.19.0 ou une version ultérieure.

```bash
pi install npm:pi-ko-sanitizer
pi -e npm:pi-ko-sanitizer
```

L'extension s'exécute sur `message_end`. Si vous utilisez aussi un convertisseur hanja-vers-hangeul, chargez d'abord cette extension afin qu'elle puisse traiter le texte d'origine.

## Fonctionnement

- **La correction par dictionnaire est activée par défaut.** Elle s'exécute localement sans aucun appel de modèle. Elle ne remplace que les segments qu'elle peut lire en entier, ajuste certaines particules coréennes et peut lire de courts suffixes en kana attachés à des mots en hangeul.
- **Mots hanja.** Une table intégrée de 236 000 entrées coréennes avec leur graphie hanja lit les mots mêlant caractères han et hangeul, ainsi que les mots hanja suivis d'une particule coréenne. Les règles de consonne initiale et la règle 렬/률 après voyelle ou ㄴ s'appliquent mot par mot. Un mot présentant deux lectures concurrentes ou dépourvu de particule/hangeul passe par la lecture de secours ci-dessous plutôt que par la table de mots.
- **Segments non reconnus.** Quand aucune entrée de table ne correspond, chaque caractère est lu avec sa lecture la plus fréquente dans la table des 236 000 mots, de sorte qu'un mot purement chinois inconnu du dictionnaire (身子 → 신자) ne laisse tout de même aucun caractère han à l'écran. La substitution est journalisée sous `zh-guess` afin qu'une mauvaise estimation reste visible dans les journaux. Un segment ne reste en chinois que lorsqu'un caractère n'a de lecture dans aucune des deux tables (cas rendu rare par la table mono-caractère), et est alors signalé comme `zh-unknown`.
- **Titres en japonais.** Une table intégrée de 7 600 paires de noms japonais–coréen corrige les titres qui introduisent un texte coréen, y compris les titres Markdown et les libellés en gras. Elle exige deux-points ou un marqueur de titre, et ignore les paragraphes japonais, les citations, les blocs de code, les égalités de lectures, les kana servant uniquement de lecture à un mot kanji et les mots traduisant aussi un adverbe coréen.
- **Formes propres au japonais.** Les variantes japonaises comme 変 ou 総 sont ramenées vers la forme hanja présente dans la table, si bien que 変化 se lit 변화. En l'absence d'entrée de mot complet, chaque caractère reste lu via les tables de caractères (`団体` → 단체, journalisé comme `zh-guess`) ; un segment n'est laissé intact et signalé en `ja-shinjitai` que si un caractère n'a de lecture dans aucune table, et une suite de kana sans lecture est signalée en `ja-kana`.
- **Caractères simplifiés.** La table de mots contient la graphie traditionnelle utilisée en coréen, si bien qu'un caractère simplifié n'y figure pas directement. Un segment simplifié est lu à travers ses formes traditionnelles : 复元 devient 복원 et 活跃 devient 활약. Un caractère ayant plusieurs formes traditionnelles (干 : 幹/乾/干) n'est lu ainsi que si toutes les formes lisibles donnent le même mot coréen ; sinon, 干扰 bascule vers la lecture caractère par caractère. Un segment simplifié est lu même entouré d'espaces, car les gloses hanja coréennes emploient les caractères traditionnels. Les segments suivis d'une particule sont aussi lus, permettant d'afficher les noms propres chinois en hangeul (广州市처럼).
- **Une seule entrée par mot.** Chaque caractère est converti vers sa forme simplifiée canonique avant consultation du dictionnaire, si bien que 緩存, 缓存 et la variante japonaise aboutissent à la même entrée (緩存 → 캐시, 服務器 → 서버, 錯誤處理 → 오류처리). Les graphies traditionnelles n'ont pas besoin d'entrées distinctes et ne peuvent donc pas diverger.
- **Mots composés.** Un composé chinois est lu selon les mots qui le composent (缓存管理 → 캐시관리, 数据迁移 → 데이터천이, 模块化 → 모듈화). Lorsqu'une seule moitié figure dans les tables, la moitié connue est conservée et l'autre est lue caractère par caractère et signalée séparément (内存清理 → 메모리청리, signalé comme `zh-guess` 清理), afin qu'un mot inconnu converge dans tous les composés où il apparaît.
- **Début de mot.** La lecture par caractère applique la règle de consonne initiale uniquement en début de mot (盧武鉉 → 노무현, 羅氏 → 나씨) et jamais à l'intérieur (行列 → 행열). Une entrée nominale sélectionnée prime sur une lecture littérale, tandis qu'un adverbe suivi d'une terminaison coréenne conserve la lecture de la table de mots (可能합니다 → 가능합니다, 完全한 → 완전한).
- La passe dictionnaire ignore le code, les URL, la prose japonaise, les gloses hanja et les termes demandés par l'utilisateur. Elle lit un segment incertain au lieu de le supprimer et ne retire jamais de texte.
- **Ce que nous ne faisons pas : bloquer les tokens han au décodage.** Une grammaire ou un masque de tokens côté serveur supprime la fuite à la source, mais s'applique à toute la génération : cela bloque aussi le chinois dans le code, les arguments d'appels d'outils et les traductions demandées par l'utilisateur. La passe sur la réponse reste donc le seul mécanisme, laissant toute sa liberté au modèle tout en corrigeant uniquement le texte affiché.

## Données intégrées et licences

Le code est sous licence MIT. Les quatre tables sont des données dérivées soumises à leurs propres licences, détaillées dans [`src/data/NOTICE.md`](src/data/NOTICE.md) : lectures de mots et de caractères hanja issues des fichiers de libhangul, paires japonais–coréen du Dictionnaire de base du coréen de l'Institut national de la langue coréenne (CC BY-SA 2.0 KR), et correspondances simplifié–traditionnel d'OpenCC (Apache-2.0). Les tables ne contiennent que des paires de mots écrits, sans définitions, exemples, médias, prompts ni sorties de modèle. `scripts/build-lexicons.py`, `scripts/build-variants.py` et `scripts/build-hanja-chars.py` les reconstruisent depuis des sources épinglées avec vérification de hachage.

## Configuration

| Variable | Valeur par défaut | Comportement |
|---|---|---|
| `PI_KO_SANITIZER_OFF` | désactivé | Définir à `1` pour désactiver la correction et la journalisation. |
| `PI_KO_SANITIZER_DEBUG` | désactivé | Active des journaux de diagnostic supplémentaires. |
| `PI_KO_SANITIZER_LOG_TEXT` | désactivé | Définir à `1` pour inclure le texte brut des fuites dans le journal local. Par défaut, seules des empreintes sont enregistrées. |

Utilisez `/zh-ko` pour voir les compteurs de session et le chemin du journal local. Laissez la journalisation brute désactivée pour les conversations sensibles. Lorsque `PI_KO_SANITIZER_LOG_TEXT=1` est actif, `npm run leaks` (ou `npm run leaks -- --min 1`) liste les segments répétés du journal qui ne figurent pas encore dans les lexiques intégrés ou locaux.

Le journal de diagnostic est créé avec les permissions `0600` dans un répertoire `0700`, et un journal existant voit ses permissions corrigées lors de l'écriture suivante.

### Vos propres noms

Un nom personnel n'a pas sa place dans une table publique. Placez-le plutôt dans `~/.pi/agent/ko-sanitizer-lexicon.json`, lu une fois au démarrage par l'extension :

```json
{ "山田太郎": "야마다 타로" }
```

Un fichier absent ou invalide est ignoré et rien n'y est écrit. Les entrées sont traitées comme des noms : elles s'intègrent aux composés et acceptent les particules coréennes comme n'importe quelle entrée intégrée.

## Développement

```bash
npm ci
npm run typecheck
npm test
```

Les tests utilisent uniquement des exemples synthétiques. Ne commitez jamais de transcriptions de conversations, d'historiques de recherche, de prompts issus de sessions réelles ni de journaux de diagnostic. Le cœur dictionnaire ne dépend pas de Pi : voir `src/sanitize.ts`. Il n'existe pas de point d'entrée npm séparé pour le cœur.

## Références hanja

Les règles d'écriture mixte ont été implémentées sans dépendance externe, en s'inspirant de [rockpicado/hanja](https://github.com/rockpicado/hanja) (MIT) et de certaines lectures de [masoris/hanja_hangul](https://github.com/masoris/hanja_hangul) (CC0 1.0). Aucune table complète de ces dépôts n'est intégrée.

## Licence

MIT.
