# pi-ko-sanitizer

[English](README.md) · [한국어](README-ko.md) · [日本語](README-ja.md) · [简体中文](README-zh-CN.md) · [Français](README-fr.md) · [Español](README-es.md) · **Português (Brasil)**

Uma extensão do [Pi](https://pi.dev) que substitui palavras chinesas e japonesas perdidas em respostas em coreano por coreano natural. Trata-se de pós-processamento, não de um tradutor nem de uma lista de bloqueio de caracteres.

```
문서에 使用된 용어를 확인하세요 → 문서에 사용된 용어를 확인하세요
표의 页面을 열어 주세요 → 표의 페이지를 열어 주세요
```

## Instalação

Requer Node.js 22.19.0 ou posterior.

```bash
pi install npm:pi-ko-sanitizer
pi -e npm:pi-ko-sanitizer
```

A extensão é executada em `message_end`. Se você também usa um conversor de hanja para hangul, carregue esta extensão primeiro para que ela possa corresponder ao texto original.

## Como funciona

- **A correção por dicionário vem ativada por padrão.** Ela roda localmente sem nenhuma chamada de modelo. Substitui apenas trechos que consegue ler por completo, ajusta algumas partículas coreanas e consegue ler terminações curtas em kana ligadas a palavras em hangul.
- **Palavras em hanja.** Uma tabela embutida com 236 mil entradas coreanas e suas grafias em hanja lê palavras que misturam caracteres han e hangul, além de palavras hanja seguidas por uma partícula coreana. As regras de som inicial e a regra de 렬/률 após vogal ou ㄴ são aplicadas palavra por palavra. Palavras com duas leituras concorrentes ou sem partícula/hangul passam pelo fallback abaixo em vez de usar a tabela de palavras.
- **Trechos fora da tabela.** Quando nenhuma entrada coincide, cada caractere é lido com a leitura que aparece com mais frequência na tabela de 236 mil palavras, de modo que mesmo uma palavra puramente chinesa nunca vista pelo dicionário (身子 → 신자) não deixa caracteres han na tela. A substituição é registrada como `zh-guess` para que palpites incorretos continuem visíveis no log. Um trecho só permanece em chinês quando algum caractere não tem leitura em nenhuma das duas tabelas (o que a tabela de caractere único torna raro), sendo relatado como `zh-unknown`.
- **Títulos em japonês.** Uma tabela embutida de 7,6 mil pares de substantivos japonês–coreano corrige títulos que introduzem texto em coreano, incluindo títulos Markdown e rótulos em negrito. Exige dois-pontos ou marcador de título e ignora prosa japonesa, citações, blocos de código, empates entre leituras igualmente sustentadas, sequências em kana usadas apenas como leitura de kanji e palavras que também traduzem um advérbio coreano.
- **Formas exclusivas do japonês.** Variantes japonesas como 変 e 総 são mapeadas para a forma hanja da tabela embutida, fazendo com que 変化 seja lido como 변화. Quando nenhuma entrada de palavra inteira coincide, cada caractere ainda é lido pelas tabelas de caracteres (`団体` → 단체, registrado como `zh-guess`); um trecho só permanece intocado e é relatado como `ja-shinjitai` quando falta leitura em ambas as tabelas, e sequências em kana sem leitura são relatadas como `ja-kana`.
- **Caracteres simplificados.** A tabela de palavras guarda a grafia tradicional usada em coreano, então caracteres simplificados não aparecem diretamente nela. Um trecho simplificado é lido por meio de suas formas tradicionais, transformando 复元 em 복원 e 活跃 em 활약. Um caractere com várias formas tradicionais (干: 幹/乾/干) só usa esse caminho quando todas as formas legíveis produzem a mesma palavra coreana; caso contrário, 干扰 recorre à leitura caractere por caractere. Trechos simplificados entre espaços também são lidos, pois glosas hanja coreanas usam a grafia tradicional, assim como trechos seguidos de partícula, permitindo que nomes próprios chineses apareçam em hangul (广州市처럼).
- **Uma entrada por palavra.** Cada caractere é normalizado para sua forma simplificada canônica antes da consulta ao dicionário, de modo que 緩存, 缓存 e a forma japonesa alcançam a mesma entrada (緩存 → 캐시, 服務器 → 서버, 錯誤處理 → 오류처리). Grafias tradicionais não precisam de entradas duplicadas e não podem divergir.
- **Palavras compostas.** Um composto chinês é lido pelas palavras que o formam (缓存管理 → 캐시관리, 数据迁移 → 데이터천이, 模块化 → 모듈화). Quando apenas uma metade está nas tabelas, a metade conhecida é mantida e a desconhecida é lida caractere por caractere e relatada isoladamente (内存清理 → 메모리청리, relatado como `zh-guess` 清理), fazendo com que uma palavra desconhecida convirja em todos os compostos onde aparece.
- **Início de palavra.** A leitura por caractere aplica a regra de som inicial apenas no começo da palavra (盧武鉉 → 노무현, 羅氏 → 나씨) e nunca no interior (行列 → 행열). Uma entrada nominal curada tem prioridade sobre a leitura literal, enquanto um advérbio seguido de terminação coreana preserva a leitura da tabela de palavras (可能합니다 → 가능합니다, 完全한 → 완전한).
- A passagem do dicionário ignora código, URLs, prosa japonesa, glosas hanja e termos pelos quais o usuário perguntou. Ela lê trechos incertos em vez de apagá-los e nunca descarta texto.
- **O que não fazemos: bloquear tokens han na decodificação.** Uma gramática ou máscara de tokens no servidor do modelo elimina o vazamento na origem, mas se aplica a toda a geração: também bloqueia chinês dentro de código, argumentos de chamadas de ferramentas e traduções pedidas pelo usuário. A passagem sobre a resposta continua sendo o único mecanismo, preservando toda a capacidade do modelo e corrigindo apenas o texto exibido.

## Dados incluídos e licenças

O código usa licença MIT. As quatro tabelas são dados derivados sob suas próprias licenças, detalhadas em [`src/data/NOTICE.md`](src/data/NOTICE.md): leituras de palavras e caracteres hanja dos arquivos de dados do libhangul, pares japonês–coreano do Dicionário Básico de Coreano do Instituto Nacional da Língua Coreana (CC BY-SA 2.0 KR) e pares simplificado–tradicional do OpenCC (Apache-2.0). As tabelas contêm apenas pares de palavras escritas; definições, frases de exemplo, mídia, prompts e saídas de modelo não são incluídos. `scripts/build-lexicons.py`, `scripts/build-variants.py` e `scripts/build-hanja-chars.py` reconstroem as tabelas a partir de fontes fixadas e verificam seus hashes.

## Configuração

| Variável | Padrão | Comportamento |
|---|---|---|
| `PI_KO_SANITIZER_OFF` | desativado | Defina como `1` para desativar correção e registro em log. |
| `PI_KO_SANITIZER_DEBUG` | desativado | Ativa logs de diagnóstico adicionais. |
| `PI_KO_SANITIZER_LOG_TEXT` | desativado | Defina como `1` para incluir o texto vazado no log de diagnóstico local. Por padrão, os achados são gravados apenas como digests. |

Use `/zh-ko` para ver os contadores da sessão e o caminho do log local. Mantenha o log de texto bruto desativado em conversas sensíveis. Com `PI_KO_SANITIZER_LOG_TEXT=1` ativo, `npm run leaks` (ou `npm run leaks -- --min 1`) lista trechos repetidos do log de diagnóstico que ainda não estão nos léxicos embutidos ou locais.

O log de diagnóstico é criado com permissão `0600` dentro de um diretório `0700`, e um log existente tem suas permissões corrigidas na próxima gravação.

### Seus próprios nomes

Um nome pessoal não deve estar em uma tabela pública. Em vez disso, coloque-o em `~/.pi/agent/ko-sanitizer-lexicon.json`, e a extensão o lê uma vez na inicialização:

```json
{ "山田太郎": "야마다 타로" }
```

Um arquivo ausente ou corrompido é ignorado, e nada é gravado nele. As entradas funcionam como substantivos: combinam-se em compostos e aceitam partículas coreanas como qualquer entrada embutida.

## Desenvolvimento

```bash
npm ci
npm run typecheck
npm test
```

Os testes usam apenas exemplos sintéticos. Não faça commit de transcrições de conversas, histórico de buscas, prompts capturados de sessões reais ou logs de diagnóstico. O núcleo de dicionário em si não depende do Pi: veja `src/sanitize.ts`. Não há um ponto de entrada npm separado para o núcleo.

## Referências de hanja

As regras de escrita mista foram implementadas sem dependências externas, com referência a [rockpicado/hanja](https://github.com/rockpicado/hanja) (MIT) e leituras selecionadas de [masoris/hanja_hangul](https://github.com/masoris/hanja_hangul) (CC0 1.0). Nenhuma tabela completa de caracteres desses repositórios é empacotada.

## Licença

MIT.
