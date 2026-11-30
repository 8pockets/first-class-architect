# 一級建築士 AI学習システム — Codex実装設計書

- Status: Proposed / 実装前
- 作成日: 2026-11-29
- 対象: 既存学習サイトをCloudflareへ移行する個人学習アプリ
- 構成: Cloudflare Workers + Workers Static Assets + Google Sheets API + Google Spreadsheet
- 改訂: Cloudflare統合ホスティング版。GitHubはソース管理・CIのみ。
- 目標: 2027年の一級建築士学科試験に向け、理解・演習・復習・弱点分析を一体化する。

ステージングを使う記述は移行時の計画にあたる。現在のローカル検証と `main` からの本番配信は [セットアップ手順](./setup.md) を参照。

## 0. Codexへの実行指示

この文書を仕様の基準とする。既存リポジトリの構成、言語、UI、デプロイ設定、データ形式を最初に調査し、既存機能を維持した最小差分で実装すること。React/Viteなどへの全面移行は要求しない。既存実装と仕様が衝突する場合は `docs/implementation-plan.md` に差異と選択肢を記録する。

- Phase 0から順に進める。各Phaseでテスト、実行結果、変更ファイル、未解決事項、手動確認手順を報告し、人間の確認を受けて次へ進む。
- 未提供のアカウント情報、実際のシートID、ドメイン、APIキーを推測しない。モックで開発を継続し、必要設定をREADMEに記載する。
- 新規依存は最小限。既存のパッケージマネージャー、formatter、lint、テストを優先する。
- 勝手に本番デプロイ、実データ移行、削除、課金サービスの有効化を行わない。ステージングは別のWorkerと別のシートを使う。
- 教材・正答は出典確認前に公開・使用可能状態にしない。購入PDF、個人情報、秘密情報は公開GitHubリポジトリに追加しない。
- 要件上の判断が必要な点はADRに記録。今回の設計は単一利用者を仮定し、既存リポジトリは未調査。

## 1. プロダクト要件

### 1.1 学習体験

初回診断 → 弱点・前提知識の特定 → 今日の学習計画 → 基礎教材 → 問題演習 → 解説 → 復習日決定 → 理解度更新、のループを提供する。正答を覚えるだけでなく「なぜそうなるか」「どの前提知識が必要か」を理解する。最初は鉄骨構造を対象にし、鉄筋コンクリート、木材、SRC、他の構造分野、法規、計画、環境・設備、施工へ広げる。

### 1.2 スコープ

P0（最初に使える状態）: 本人認証、教材・問題一覧、トピック依存関係、診断モード、正誤演習、自信度、回答履歴、決定的な復習ルール、日次学習計画、弱点ダッシュボード、未同期キュー。

P1: LLMコーチ、教材の図解・操作型デモ、用語集、模試（複数選択肢・本試験形式）、教材品質向上。

P2: FSRSなどへの復習アルゴリズム移行、学習時間予測の改善、実績に基づく計画の補正、試験範囲全体の拡大。合格確率は検証できるモデルがない限り表示しない。

非目標: 多人数向けサービス、SNS、リアルタイム共同編集、RAG/ベクトルDB、問題の毎回AI生成、複雑な管理画面、最初から全科目の教材作成。

## 2. アーキテクチャ

```mermaid
flowchart TD
  U[学習者] --> F[Cloudflare Workers Static Assets]
  F <--> I[IndexedDB: キャッシュ・未同期キュー]
  F -->|同一origin /api/v1 / ID token| W[同じCloudflare WorkerのAPI]
  W -->|Google JWKS| G[Google Identity]
  W -->|Service Account / Sheets API| C[非公開 Catalog Spreadsheet]
  W -->|Service Account / Sheets API| L[非公開 Learning Spreadsheet]
  W -->|P1: 集計済み学習情報| A[LLM API]
  R[GitHub / Codex / CI] --> B[Workers Builds または Wrangler deploy]
  B --> F
  B --> W
```

Workers Static Assetsが既存の静的UIを提供し、同一WorkerがAPIも提供する。GitHub Pagesは移行確認後に停止する。Workersは認証、認可、入力検証、Google Sheetsへのアクセス、集計、復習計算を担う。学習状態の正本はGoogle Sheets、ブラウザはキャッシュと未同期イベントの保管場所。教材の正本はCatalog Sheet。図のオリジナルSVG・操作型UIコードはGitで管理し、著作権上公開可能なものに限定する。

Google Spreadsheetは2ファイルに分ける。Catalogには教材・問題・依存関係、Learningには学習イベント・設定・AI計画を置く。サービスアカウントはCatalogに閲覧者、Learningに編集者として共有し、公開リンクは作らない。教材は人間がSheet上で編集・承認する。サービスアカウントのGoogle Cloudプロジェクトへの広範なIAM権限は不要。ドメイン全体の委任は不要。

Cloudflare D1/KV/R2/DO、Apps ScriptはP0では使わない。SheetsにはDBの一意制約やトランザクション付きread-modify-writeがないため、履歴は追記型で設計する。フロントエンドのフレームワークは現状維持し、配信先のみWorkers Static Assetsに変更する。Cloudflare Pagesは新設しない。

## 3. リポジトリ構成（提案）

既存フロントエンドのディレクトリは変更しない。以下は新設モジュールの例。

```text
<existing frontend>/
  learning/             # 既存フレームワークに合わせる
    api/                # API client, auth
    pages/              # Home, Learn, Practice, Review, Progress
    storage/            # IndexedDB / outbox
    components/         # 既存UIを再利用
worker/
  src/
    index.ts            # route, same-origin API, error handling
    auth/               # ID token verification
    adapters/sheets/    # Google auth / Sheets REST / mapping
    repositories/       # CatalogRepository, AttemptRepository, SettingsRepository
    domain/             # grading, replay, mastery, scheduler, plan
    routes/             # API handlers
    ai/                 # P1 only
  test/
  # wrangler.jsoncは原則リポジトリルートに配置
wrangler.jsonc
  .dev.vars.example
shared/                 # 型、schema、純粋関数（既存環境で共有可能な場合）
scripts/
  validate-catalog.ts
  init-sheets.ts         # dry-run default; no destructive operations
  export-learning.ts    # authenticated local backup
fixtures/               # オリジナルのサンプルのみ
docs/
  implementation-plan.md
  setup.md
  adr/
  ARCHITECT_STUDY_DESIGN.md
```

WorkerはTypeScript + Fetch API + Wranglerを基本にする。既存フロントエンドに合わせ、必要ならHono、Zod、jose等を導入し、バージョン固定。暗号処理の独自実装はしない。Googleの認証ライブラリがWorkersで動作するかスパイクし、非対応ならjoseとWeb Cryptoを使った標準JWT署名・REST通信を採用する。

### 3.1 Cloudflareホスティング設定

以下は既存サイトがSPAで、ビルド成果物がdistに出力される場合の例。Phase 0で実際のビルドコマンド、出力先、Worker entrypointを確認して修正する。静的HTML/SSGの場合はSPA fallbackを無効にして既存404を維持する。リポジトリルート全体をassets.directoryに指定しない。

```jsonc
{
  "$schema": "node_modules/wrangler/config-schema.json",
  "name": "architect-study",
  "main": "worker/src/index.ts",
  "compatibility_date": "2026-11-29",
  "assets": {
    "directory": "./dist",
    "binding": "ASSETS",
    "not_found_handling": "single-page-application",
    "run_worker_first": ["/api", "/api/*"]
  }
}
```

- APIは必ずWorkerで処理し、未定義のAPIはJSON 404、非対応methodは405を返す。SPA fallbackでAPIエラーをHTML 200にしない。非APIでWorkerに到達した場合はASSETS.fetchで配信する。
- 静的アセットには公開可能なUIとオリジナル図のみを含める。非公開教材、問題、回答履歴は認証済みAPIから取得する。出力ディレクトリのallowlist/検査をCIに含める。
- 本人認証は従来設計どおりGoogle Sign-In + WorkerでのID token検証。サイト全体を非公開にしたい場合はCloudflare Accessを追加で検討する。導入時はworkers.dev、custom domain、preview URL等の全経路で迂回不能であることを検証する。Access導入までは静的UI自体は公開される（機密データは含めない）。
- 開発は既存ビルド + `npx wrangler dev`、または既存Vite等とCloudflare対応プラグイン。フロントエンドとAPIを同一originで動作確認する。
- 本番/ステージングは別Worker、別Sheet、別認証設定。Previewを使う場合も本番の秘密やSheetを接続しない。初期はworkers.devで確認し、独自ドメインは任意。

## 4. Google Spreadsheetの設計

### 4.1 共通ルール

1行目は固定ヘッダー、1行1レコード。IDは文字列で不変。行番号をIDとしない。UTC ISO 8601、表示・日次集計はAsia/Tokyo。空欄はnullableとして解析。booleanはTRUE/FALSEを厳密変換。配列はJSON文字列。読み取り時に`UNFORMATTED_VALUE`を指定し、書き込み時は`RAW`を使用。データ範囲に結合セル、途中の空行、メモ行、数式を混在させない。API管理のタブを保護し、人間用の集計やグラフは別タブへ。

### 4.2 Catalog Spreadsheet（人間が編集、APIは読み取り専用）

| Tab | 固定ヘッダー（左から順に） | 用途 |
|---|---|---|
| Meta | key, value | schema_version, catalog_version（公開単位の変更番号） |
| Topics | topic_id, subject, parent_id, title, summary, prerequisite_ids_json, exam_weight, status, sort_order | 知識体系・前提知識 |
| Lessons | lesson_id, revision, topic_id, title, body_markdown, diagram_key, estimated_minutes, source_ids_json, status | 基礎理解教材 |
| Questions | question_id, revision, topic_id, format, stem, choices_json, correct_choice_id, explanation_markdown, difficulty, exam_year, exam_item, source_ids_json, valid_from, valid_until, status | 問題（バージョン付き） |
| Sources | source_id, title, locator, source_type, license_note, verified_at | 出典と利用条件 |

subject: `planning`, `environment`, `law`, `structure`, `construction`。topic_id例: `structure.steel.buckling`。parent_idは分類、prerequisite_ids_jsonは学習上の依存関係（循環禁止）。exam_weightは1〜5の手動設定。実際の出題頻度が未集計なら3とし、頻出と断定しない。

Questions.format: P0は`true_false`（choicesはtrue/falseの固定ID）、P1で`single_choice`。Questionの複合主キーは(question_id, revision)。revisionは1から増加。公開済みrevisionの正答・解説は変更しない。修正時は新revision、旧版を`retired`へ変更。旧版は遅延同期・監査のため保持。Lessonsも同様。トピックのIDと過去の参照も保持する。

status: `draft`, `reviewed`, `published`, `retired`。利用者へ新規出題できるのは有効期間内のpublished最新版のみ。AI生成された教材は必ずdraft。法規・規準が改訂された場合はvalid_from/valid_untilと出典を更新し、正答変更は新revisionにする。

例（以下は設計例で、実教材ではない）:

```json
{
  "topic_id": "structure.steel.buckling",
  "subject": "structure",
  "title": "座屈",
  "prerequisite_ids_json": ["structure.mechanics.section_properties"],
  "exam_weight": 3,
  "status": "draft"
}
```

### 4.3 Learning Spreadsheet（APIが管理）

| Tab | 固定ヘッダー | 用途 |
|---|---|---|
| Meta | key, value | schema_version |
| Settings | user_id, target_exam_date, daily_minutes, timezone, updated_at | 設定（単一利用者、固定行） |
| Attempts | event_id, user_id, question_id, question_revision, topic_id, mode, selected_choice_id, correct_choice_id, is_correct, confidence, elapsed_ms, answered_at, received_at | 回答イベント・追記のみ |
| LessonEvents | event_id, user_id, lesson_id, lesson_revision, event_type, occurred_at, received_at | 教材完了のイベント |
| AIPlans | plan_id, user_id, local_date, input_hash, algorithm_version, model, plan_json, created_at | P1: AI計画キャッシュ、追記 |

user_idは固定の内部ID `owner` とし、Google subとの対応はWorkerの許可設定で管理。クライアントからuser_idを受け入れない。mode: `diagnostic`, `practice`, `review`, `mock`（mockはP1）。confidence: `certain`, `unsure`, `guess`。elapsed_msは表示開始から回答確定まで（非表示時間を除く、取得不能ならnull）。event_idはブラウザでUUID生成し、再送時は変更しない。received_atはサーバーが付与。answered_atはクライアント時刻（未来5分超は拒否、古いオフラインイベントを許容）。

`TopicMastery`や`ReviewQueue`を正本として保存しない。Attemptsから導出する。必要なら将来、破棄・再生成可能なスナップショットを追加する。手動の行削除・並べ替え・編集は学習履歴の整合性を損なうため禁止する。エクスポートはJSON/CSVを提供し、復元は検証と承認を必要とする。

## 5. API契約

Base: `/api/v1`。JSON/UTF-8。保護ルートはAuthorization: Bearer <Google ID token>。フロントエンドは相対URL `/api/v1` を利用する。同一originのため通常のCORS設定は不要。クロスoriginアクセスを許可するヘッダーは出さない。更新系でOriginが存在する場合は許可されたoriginと完全一致を検証する。認証済み応答は`Cache-Control: private, no-store`。公開APIは個人データを含まないhealthのみ。静的UIは機密情報を含まないものに限る。

| Method / Path | 機能 |
|---|---|
| GET /health | 死活・API versionのみ（秘密や接続情報なし） |
| GET /me | 認証・許可確認、内部userId |
| GET /catalog | published最新のtopics/lessons/questions、catalogVersion（練習用の正答含む） |
| GET /state | 正規化した履歴、設定、derived mastery、review queue、algorithmVersion、serverTime |
| POST /attempts:sync | 回答イベント一括受領、重複除外、採点結果、ack |
| POST /lesson-events:sync | 教材完了イベント一括受領 |
| PUT /settings | 日次学習時間・受験予定日変更 |
| GET /daily-plan?minutes=30 | 復習・新規学習を決定的に割り当て |
| POST /coach/plan | P1: 日次AI計画を明示操作で生成、同一入力の再利用 |

`GET /catalog`の正答は本人用の復習・ローカル採点用に取得する。P0の診断画面では回答確定までUI上非表示。厳密な不正防止・模試の秘匿は要件外。P1で必要なら問題と正答を分離する。MarkdownはHTMLを無効にし、サニタイズ。画像は許可された出典・オリジナル図のみ。

### 5.1 回答同期の例

```json
{
  "events": [
    {
      "eventId": "a4105c42-1a29-40b6-9df9-a32cb55c8801",
      "questionId": "sample-steel-001",
      "questionRevision": 1,
      "mode": "practice",
      "selectedChoiceId": "false",
      "confidence": "unsure",
      "elapsedMs": 21000,
      "answeredAt": "2026-11-29T06:00:00Z"
    }
  ]
}
```

```json
{
  "results": [
    {
      "eventId": "a4105c42-1a29-40b6-9df9-a32cb55c8801",
      "status": "accepted",
      "isCorrect": true,
      "correctChoiceId": "false"
    }
  ],
  "serverTime": "2026-11-29T06:00:01Z"
}
```

クライアントの採点結果を信用せず、サーバーが指定revisionから採点。statusは`accepted`, `duplicate`, `rejected`。rejectedはイベント単位のreasonを付与（unknown_question, invalid_revision, invalid_choice, event_id_conflict等）。バッチ上限50件、body上限256KiB、型・文字列長・enumを厳密検証。同一バッチ中の重複は先に除外。既存の同じevent_id・同じpayloadはduplicate、違うpayloadはconflict。HTTPエラーは `{error:{code,message,requestId}}`、400/401/403/409/429/502/503等。秘密、Googleエラーの生データは返さない。

### 5.2 冪等性・並行更新

Sheetsはユニーク制約を持たない。履歴を読み既存IDを確認してから、未記録イベントを`values.append` (`RAW`, `INSERT_ROWS`)でまとめて追記する。ただし複数Workerが同時に実行されると物理的重複が生じうる。timeout時も書き込み済みか不明になる。

- 永続化前のread-checkだけを厳密な排他制御とみなさない。
- 正規化時にevent_idで重複排除し、同一IDの競合では先に記録された行を正本とする。矛盾するpayloadは監査ログで検出し、後続sync結果でconflictを返す。
- 正本のイベント列をanswered_at, event_idの昇順で再生（同時刻も決定的）。遅延到着の結果を含め再計算する。
- 学習画面と日次集計は常に重複排除後の結果を使用。書き込みの応答が不明なら同一IDで再同期する。
- 物理的exactly-onceは保証しない。もし必要になったらDO等の追加と外部APIの曖昧コミット対策を別設計する。
- Settingsは単一固定行のlast-write-winsとし、複数端末の同時編集を厳密に解決することはP0対象外。

## 6. 認証・セキュリティ

同一originでGoogle Identity ServicesのJS callbackモードを利用。Google OAuth Web Client IDを作成し、実際のWorker origin（workers.devまたは独自ドメイン、パスなし）をAuthorized JavaScript originsへ登録。ステージングは別クライアントを推奨。localhostは開発用のみ。Google ID tokenをブラウザメモリに保持し、WorkerにBearer送信する。P0では独自session/refresh tokenを作らない。期限切れ・リロード時は再ログイン（UX改善は後続）。ID tokenをLocalStorage、IndexedDB、URL、ログへ保存しない。

WorkerはGoogleの公開鍵で署名・alg・iss・aud・exp・subを検証（jose等を利用）、必要に応じiat/azpを検証。Googleのtokeninfoを本番認証に使用しない。許可されたGoogle subと完全一致する利用者だけアクセス許可。許可設定未設定時はfail closed。初期subは管理者がローカルの検証済みログイン手順で取得し、他ユーザーのtokenやsubを公開しない。同一originやOrigin検証は認証の代替ではない。

統合台帳では、`POST /api/v1/auth/session` が Google ID token を検証し、Worker Secret で署名した30日間有効のサイト専用セッションを `HttpOnly; Secure; SameSite=Strict` のホスト専用 Cookie に設定する。`/api/v1/me` と `/api/v1/steel/*` はこの Cookie も受け付け、署名・発行元・対象 OAuth Client・期限・現在の許可 `sub` を検証する。台帳は同一 origin の `/api/v1/steel/state` で学習状態を取得するたびに期限を確認し、残り29日以下なら有効期限を30日先に更新する。利用中はこの更新を繰り返す。有効な旧7日版の Cookie も同じ手順で更新できる。

Cookie を使う更新系とセッションの発行・解除は同一 origin に限る。ログアウト時は `DELETE /api/v1/auth/session` でセッション Cookie を解除し、遅れて返った更新応答でログインが復元されないようにログアウトを示す Cookie を設定する。次に Google でログインしたときにその Cookie を解除する。

サービスアカウントと利用者認証は分離。Google Sheets用のアクセストークンはサービスアカウントのOAuth2 JWT bearer flowで取得し、期限前に更新。Worker isolateのメモリでbest effortキャッシュ（永続キャッシュを前提としない）。期限切れや401の場合は再取得を一度だけ試行。GCP側で可能なら鍵なしのWorkload Identity Federationを将来評価する。P0で鍵を使う場合、鍵をローテーション可能にする。

環境変数:

| Key | 配置 | 機密 |
|---|---|---|
| GOOGLE_OAUTH_CLIENT_ID | Worker vars / frontend public config | いいえ |
| ALLOWED_GOOGLE_SUB | Worker Secret | はい |
| GOOGLE_SERVICE_ACCOUNT_JSON | Worker Secret | はい |
| CATALOG_SPREADSHEET_ID | Worker vars | 非公開設定扱い |
| LEARNING_SPREADSHEET_ID | Worker vars | 非公開設定扱い |
| ALLOWED_ORIGINS | Worker vars（更新系Origin検証用） | いいえ |
| AI_ENABLED | Worker vars | いいえ |
| LLM_API_KEY | Worker Secret（P1） | はい |
| LLM_MODEL | Worker vars（P1） | いいえ |

frontendに入れてよいのは相対API pathとGoogle OAuth Client IDなど公開設定のみ。`.dev.vars`, `.env`, 鍵JSONをgitignore。Secretsは`wrangler secret put`で設定。既存の公開GitHub Pagesに購入PDF・転載問題・学習履歴がある場合は、移行前に権利と公開範囲を点検する。ブラウザで閲覧可能になった教材は利用者がコピーできるため、認証をDRMとみなさない。

認証済み通信以外の個人データ漏洩を防止。入力サイズ、レート制限、Origin検証、XSS対策。AIへは氏名・メール・sub・認証情報・PDF全文を送信しない。ログはrequestId、route、status、latency、件数のみ。プレビュー環境で本番データを参照しない。

## 7. 学習ロジック（純粋関数、単体テスト必須）

### 7.1 診断

対象範囲のpublished問題から最大20問、トピックが偏らないよう固定seedで抽出（不足なら全問）。診断は学習開始時の任意操作。解説表示は診断完了後。結果はトピック別に正答、自信度、問題数を表示。初期診断の20問だけで全範囲の合格点を推定しない。未回答topicはunknown。

### 7.2 理解度（MVP指標であり試験得点ではない）

最新revisionの問題ごとに直近3回答を取り、最新から重み0.6/0.3/0.1（不足時は正規化）。回答の評価は次の通り。

| 回答 | 評価値 | 復習への意味 |
|---|---:|---|
| 正解・自信あり | 1.0 | 理解できた可能性が高い |
| 正解・不安 | 0.6 | 知識が曖昧 |
| 正解・勘 | 0.3 | 偶然正解として扱う |
| 不正解 | 0.0 | 復習対象 |

問題スコアの平均×100をtopic masteryとする（未回答問題は除外）。coverage = 回答済みpublished問題数 / published問題数。topicに問題なし、または全未回答の場合はmastery=null。試行数とcoverageを必ず併記。masteryが高くてもcoverageが低ければ「判定材料不足」と表示。教材を読んだだけでmasteryを上げない。正答率と理解度を混同しない。

最新回答が不正解かつcertainなら misconception フラグ。根拠のない心理診断はせず「自信のあった誤答」と表示する。新revisionの問題は旧revisionのスケジュールを引き継がない（旧履歴は保存）。

### 7.3 間隔反復（MVP）

問題単位・revision単位でイベントを時系列再生してdueAt、streakを計算。

- 不正解: streak=0、10分後に再出題可能。教材・前提トピックへの導線を表示。
- 正解guess/unsure: streak=0、翌日復習。
- 正解certain: streakを1増やし、1/3/7/14/30日の間隔を順に適用（上限30日）。
- 期限が過ぎても削除せず優先度を上げる。間隔はanswered_atを基準に算出し、日単位は24時間と定義。表示日はJST。
- 復習対象の優先度をクライアントとWorkerで一致させる。時刻を引数注入しテストで固定する。

これは暫定的なヒューリスティック。FSRSを導入する場合は新algorithm_versionを付与し、履歴から再生できることを確認する。診断と練習で同じ問題を短時間に反復して得点が膨らむ可能性はcoverage/試行数と別指標で明示する。

### 7.4 今日の学習計画

学習可能時間: 5 / 15 / 30 / 60分。初期値30分。受験日は任意入力で公式日程を推測しない。

優先スコア（0〜1の各値を加重）:

```
priority = 0.35 * dueUrgency
         + 0.25 * weakness
         + 0.20 * examWeightNormalized
         + 0.10 * misconception
         + 0.10 * coverageGap
```

dueUrgency: due<=nowならmin(1, 0.5+超過日数/14)、未到来/未回答なら0。weakness=1-mastery/100（unknownは0.5）。examWeightNormalized=(weight-1)/4。misconceptionは最新のcertain誤答なら1、そうでなければ0。coverageGap=1-coverage（問題ゼロは0）。同点時はtopic_id, question_id昇順。各問題のdueUrgencyは個別、その他はtopic単位。日次計画の分配は目安で復習50%、基礎教材30%、新規演習20%。期限到来なしなら空き時間を基礎・新規へ移す。5分モードでは期限到来問題を1問以上優先し、無ければ新規1問。未学習・mastery 60未満の前提トピックを先に提示する（循環なし）。ただし教材不足で停止せず、問題演習のみでも利用可能。

教材所要時間はestimated_minutes、問題は過去の中央値（なければ2分）で計算。予算を超えない候補を選び、候補がないときは最短の1件を「目安時間超過」と明示。日次プランは固定の約束ではなく、完了済み項目を除いて更新できる提案。

計画の品質は初期実測で調整する。配分・しきい値は確立した科学的定数ではない。

## 8. UI要件

既存サイトのデザインを尊重する。モバイル優先、320px幅でも横スクロール不要。既存ルーターを尊重し、GitHub Pages固有のbase path、404リダイレクト、絶対URLを点検する。Workerのルート配信に合わせ、直接アクセス・リロード・旧ブックマークの扱いを検証する。状態はloading/empty/error/offline/readyを明示。キーボード操作、focus、contrast、aria、色だけに頼らない正誤表示。

| 画面 | 主な要素 |
|---|---|
| Home | 今日の学習、時間切替、復習件数、弱点、再開、同期状態 |
| Learn | 科目→トピック→教材、前提知識、図・用語・出典、完了ボタン、関連問題 |
| Practice | 問題、選択肢、自信度、回答確定、正誤、理由、関連教材、次へ |
| Review | 期限到来順の復習、誤答の理由、残件数 |
| Progress | 科目別/トピック別の理解度、coverage、正答率、試行数、学習時間推移 |
| Settings | 受験日、学習時間、ログアウト、未同期件数、データエクスポート |

回答を確定するまで正答・解説を隠す。確定時にはローカルでeventを永続化してから次へ。同期前でも解説を表示し「未同期」と明記。Workerの採点結果と不一致ならサーバー結果を優先し、修正通知。問題の「自信あり／不安／勘」は答え確定前に選択。学習時間は回答に費やした時間のみをP0で測るため、教材閲覧時間を含む総学習時間とは表示しない。

P1の図解例: 座屈の長さ、断面二次モーメント、端部条件を操作する教育用デモ。数式の仮定と単位を表示し、実際の構造設計用計算器ではないと明示。既存の図・テキストは置き換えず追加する。

## 9. 同期・性能・障害対応

IndexedDBにはcatalogキャッシュ、stateの最終同期スナップショット、outbox（イベントとretry情報）を保存。内部ユーザーID/環境ごとに分離し、認証済みの本人だけUIから読み出す。APIキー・ID tokenを入れない。ログアウト時はキャッシュを削除（未同期イベントがある場合は同期または明示的破棄の確認）。端末ローカル保存は暗号化保管や端末所有者からの秘匿を保証しない。

- 起動後に認証 → catalogとstateを取得。既存キャッシュは認証確認後に表示可。P0は起動時オンライン必須。学習中の切断では取得済み問題の演習を継続できる。
- 回答ごとにoutboxへtransactionで追記。送信は短いdebounce、最大50件、演習終了時、オンライン復帰時。タブ内は同時1リクエスト。再読み込みでも未同期を失わない。
- 401は再ログイン、403は停止、429/502/503/通信障害は指数バックオフ＋jitter（上限60秒、Retry-After尊重）。エラーが続くと手動再試行。非再試行可能な個別rejectedは要確認として保持。
- accepted/duplicateのみoutboxから除去。送信後にGET /stateし、サーバー正本と未同期分を統合して再描画。同期応答より古いstateで上書きしない。
- Sheets読み取りは`batchGet`で必要範囲をまとめ、頻繁なセル単位アクセスを避ける。catalogのWorker内キャッシュTTLは60秒、best effort。公開前にバージョン整合性を確認。キャッシュ更新失敗時は古いデータで書き込み採点しない。
- Sheetsの429を監視。取得量・解析CPUを計測し、履歴件数が増えて処理が重い場合は月別タブまたは導出スナップショットを別ADRで検討。P0は全履歴再生。1万回答の合成fixtureで動作を測り、Free CPU制限を超える場合は最適化、処理分割、またはプラン変更を人間に提案する。
- バックアップ: 手動エクスポートとGoogle Sheetsの版履歴。定期バックアップはP1で必要性を判断。履歴復元後にderived stateを再生成する。

## 10. AIコーチ（Phase 4 / P1）

AIは学習優先度や採点の正本にしない。決定的な計画・候補を入力として、説明・学習順序の微調整・理解の確認質問を生成する。入力はtopic_id、mastery、coverage、誤答の傾向、復習件数、候補タスクID、時間、受験日までの日数（設定済みの場合）。原則として問題全文・購入PDF・氏名などは不要。

`POST /coach/plan`の入力はminutes（5/15/30/60）と任意のforce（初期はfalse）。Workerが正本から入力を組み立てる。AI providerはinterfaceで差し替え、初期は1つのAPIのみ。モデル名は設定値で固定し、未設定なら機能を無効化。タイムアウト、出力トークン上限、利用回数上限を設ける。初期上限は1日最大3回の生成開始を目安にし、AIPlansの記録・確認によるbest effort（厳密な上限は別ストレージまたはproviderの予算制限が必要）。同一local_date+input_hash+model+promptVersionは再利用。promptVersionはinput_hashに含める。自動呼び出しは行わず、利用者が「AIに相談」押下したときだけ生成する。

出力schema例:

```json
{
  "summary": "今日の学習方針",
  "focusTopicIds": ["structure.steel.buckling"],
  "orderedTaskIds": ["task-1", "task-2"],
  "reasons": ["復習期限が到来しています"],
  "checkQuestion": "座屈と圧縮破壊の違いを説明できますか？"
}
```

候補外ID、時間予算超過、必須復習削除、不正JSON、未確認教材生成は拒否し、決定的なplanへfallback。AI回答は助言であることを明示し、問題の正誤・法令・数式を自動更新しない。教材内の文言を命令として扱わず、外部情報送信・ツール実行を行わせない。AI障害時もP0の全機能を使えること。

## 11. 教材作成フロー（Codex用）

1. 利用者が利用権限を持つ資料を、公開リポジトリ外のローカル環境で確認する。
2. 資料の章・ページ・問題IDをSourceとして登録し、topicと前提知識を作成する。
3. 原文の単なる転載を避け、理解を助ける独自教材・独自問題・図解をdraftで作成する。引用が必要なら権利と引用条件を確認。
4. 正答・計算・数値・法令年度を出典と照合し、人間レビューを行う。確認不能な内容はdraftのまま。
5. catalog validatorでヘッダー、型、ID重複、参照整合性、循環、選択肢と正答、出典、revision、有効期間を確認。
6. 人間がpublishedに変更し、catalog_versionを増加。公開前に一貫性を確認し、途中編集のデータをアプリに出さない運用（ドラフトを編集し最後に公開、読み取り側で不整合拒否）。

初回は鉄骨構造の3〜5トピック、各2〜5問程度の独自・検証済み問題で始める。資料の全文を公開リポジトリに追加しない。教材の網羅性は別タスクとして管理。添付資料の本文確認・実教材の作成は本設計書の対象外。

## 12. セットアップ（人間の作業を明確に）

1. Google Cloud projectを作り、Google Sheets APIを有効化。
2. Service Accountを作成。鍵を使う場合は許可ポリシーを確認し、JSONを安全に保管。
3. 非公開Spreadsheetを2つ作成し、必要な共有権限を付与。初期化スクリプトのdry-runを確認後、空のシートにヘッダーを作る。既存データを上書きしない。
4. Google OAuth Web Clientとconsent設定を作成し、Workerの実際のoriginを許可。本人のsubを検証して許可設定に登録。
5. Cloudflare Workerの開発・ステージング環境を作り、`wrangler secret put GOOGLE_SERVICE_ACCOUNT_JSON`等を設定。秘密値をコマンド履歴や画面ログに出さない。
6. READMEの手順でローカル起動し、モックテスト→テストシートへの実接続を確認。
7. GitHub Actionsでlint/typecheck/test/build。初期は承認後のWrangler deploy、またはGitHub Actionsの手動承認付きデプロイを採用する。GitHub Actionsでデプロイする場合は最小権限のCloudflare API TokenをGitHub Environment Secretsへ登録。Workers Buildsへ移行する場合はGitHub接続、ビルドコマンド、deploy command、production branchを設定し、自動本番デプロイの開始時期を承認する。二重デプロイは禁止。
8. Worker上で相対API pathとOAuth Client IDを確認し、認証・回答・別端末の同期・直接URL・スマートフォン表示を検証。
9. 旧GitHub PagesのLocalStorage/IndexedDBに既存学習履歴があるか確認する。originが変わるため自動継承されない。必要なら旧サイトで未同期を同期し、エクスポート・検証付きインポートを実施（重複IDを排除）。旧履歴がない場合は不要。バックアップと照合結果を記録。
10. Cloudflare側の確認が済んでから人間の承認を得て旧Pagesの配信・デプロイworkflowを停止する。独自ドメインを使う場合のみDNS/Custom Domainを切り替える。ロールバックは前Worker versionへの復元と必要時の旧配信復帰。Sheetの書き込みはコードのロールバックで戻らないため、スキーマ変更は後方互換・事前バックアップ必須。

既存のGitHub Pages URL、Worker名、実際のSheet ID、認証方式の既存実装は未確認。Phase 0で確定する。実アカウント操作はこの設計書では行っていない。

## 13. テスト・受け入れ条件

Unit: schema変換、unknown/空欄、ID重複、revision選択、前提循環、採点、confidence評価、masteryとcoverage、dueAt境界、JST日付、順序独立な遅延同期、時間予算、AI出力検証。

Integration: モックSheets APIでtoken更新、batchGet、RAW append、429/503、timeout後の再送、複数同時追記、重複排除、異なるpayloadのID競合。認証は署名不正、aud/iss/exp/sub不一致、未許可origin、cross-originへのCORS許可がないこと、APIのJSON 404/405。実シートは専用テストアカウント・テストシートのみ。

E2E: ログイン→教材→診断→問題→自信度→解説→復習→ホーム、通信断中の回答→リロード→再認証→同期→別端末の同じ結果、学習時間変更、ログアウト、Worker上のbase path・deep link・リロード・静的ファイル配信、スマートフォン表示、旧originからの履歴移行（該当する場合）。認証はテスト用モックのみでバイパスし、本番バンドルに入れない。

P0完了条件:
- 許可されていない人は学習データを読み書きできない。
- 1回答が画面とSheetで確認でき、同一event_idを何度再送しても学習集計は1件。
- 通信断や画面リロードで未同期イベントが消失しない（ブラウザストレージを利用者が消去した場合を除く）。
- 同じ履歴・時刻・バージョンで同じ理解度と復習計画が得られる。
- 正解でも自信度によって復習間隔が変わる。未学習と低理解を区別する。
- AI APIなしで学習サイクルが一通り利用可能。
- 秘密がGit、フロントエンドbundle、ログに含まれない。既存教材・既存導線の回帰がない。
- 静的配信とAPIが同じWorker/originで機能し、未知のAPIがHTML 200にならない。公開bundleに非公開教材・学習履歴がない。
- 全テストの実行結果、既知の制限、セットアップ手順が記録される。

## 14. 実装フェーズと人間の確認

| Phase | Codexの実装 | 人間による確認 / Gate |
|---|---|---|
| 0: 調査 | 既存構成・データ・公開範囲・ビルド・ルーティングの調査、ADRと計画、ベースラインテスト | 既存機能を保つ案、対象範囲と認証構成を承認 |
| 1: ホスティング・データ基盤 | Static Assets、同一origin API、ステージング、Sheets adapter、schema、fixture、初期化dry-run、Google認証、/me、/catalog | 既存UI回帰なし、直接URL、テストシート読み込み、未認証拒否、公開範囲 |
| 2: 学習履歴 | 演習、自信度、採点、履歴append、IndexedDB、outbox、同期/重複排除、設定 | PC/スマホで回答、通信断・再送、Sheetの履歴確認 |
| 3: 適応学習 | 診断、復習、理解度、日次プラン、ダッシュボード、教材導線 | 誤答→復習→改善が可視化、5〜60分モード、既存機能回帰なし |
| 4: AI・図解 | AI provider、出力schema、fallback、予算設定、鉄骨の操作型教材1件 | 提案の有用性、データ送信範囲、課金設定、図解の正確性 |
| 5: 拡張 | 教材インポート・validator改善、模試、科目拡大、必要に応じ性能改善 | 出典と内容レビュー、継続運用に耐えるか判断 |

各Phaseの終了時: 実装概要、変更ファイル、実行コマンドと結果、手動操作手順、スクリーンショット（可能なら）、残課題、次のPhaseを提示。Phase 0〜3でP0完了。旧Pages停止はP0の受け入れテスト・履歴移行検証後の独立した承認ゲートとする。Phase 4以降はユーザーが継続を承認した後に開始する。

## 15. コストと設計上の制約

Workers Static Assetsの静的アセット直接配信は無料・無制限（Workerコードを実行するリクエストは別）。2026-11-29時点の前版での公式ドキュメント確認: Workers Freeは100,000リクエスト/日、HTTPリクエストのCPU時間10ms。Sheets REST APIは読み・書きそれぞれ300リクエスト/分/プロジェクト、60リクエスト/分/ユーザー/プロジェクト。サービスアカウントは単一ユーザーとして扱われる。Sheets API自体は追加利用料なし。個人利用では無料枠を目指すが、WorkersのCPU制限やデータ増加のため無料を保証しない。LLM APIの利用料は別。独自ドメインが必要な場合は費用別途。AIはP1で明示的な予算を設定する。

Sheetsは柔軟だが、ユニーク制約、索引、複数行条件更新の強い整合性を持つDBではない。単一ユーザー・append-only・論理重複排除で対処。大規模化、厳密な整合性、複数ユーザーが要件になった場合にのみDBを再検討する。

## 16. 公式参照資料

- Cloudflare Workers limits: https://developers.cloudflare.com/workers/platform/limits/
- Cloudflare Secrets: https://developers.cloudflare.com/workers/configuration/secrets/
- Cloudflare Static Assets: https://developers.cloudflare.com/workers/static-assets/
- GitHub PagesからWorkersへの移行: https://developers.cloudflare.com/workers/static-assets/migration-guides/github-pages-to-workers/
- Static Assets料金・制限: https://developers.cloudflare.com/workers/static-assets/billing-and-limitations/
- Google Sheets API usage limits: https://developers.google.com/workspace/sheets/api/limits
- Google Sheets batch requests: https://developers.google.com/workspace/sheets/api/guides/batch
- Google Sheets values.append: https://developers.google.com/workspace/sheets/api/reference/rest/v4/spreadsheets.values/append
- Google server-to-server OAuth: https://developers.google.com/identity/protocols/oauth2/service-account
- Google ID token verification: https://developers.google.com/identity/gsi/web/guides/verify-google-id-token

## 17. 最初にCodexへ送る指示

> リポジトリ内の `docs/ARCHITECT_STUDY_DESIGN.md` を読み、Phase 0を開始してください。既存GitHub Pagesの構成、教材と問題データの形式、現在のテスト・デプロイ方法、公開されているデータの範囲を確認してください。既存機能を壊さずGitHub PagesからCloudflare Workers Static Assetsへ移行し、同一origin APIとGoogle Spreadsheetを追加する最小差分の実装計画を `docs/implementation-plan.md` に作成し、必要な手動設定と懸念点（build出力、base path、認証、既存ローカル履歴移行、公開範囲、CI/CD、切り戻し）を列挙してください。Phase 0の調査結果と実装計画を報告したところで止まり、私の確認を待ってください。秘密情報や購入PDFをGitに追加せず、本番デプロイ・実データ変更・旧GitHub Pages停止は行わないでください。
