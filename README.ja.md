<p align="center">
  <img src="https://img.shields.io/github/stars/VeteranBoLuo/light-note?style=for-the-badge&color=615ced" alt="stars">
  <img src="https://img.shields.io/github/actions/workflow/status/VeteranBoLuo/light-note/ci.yml?branch=main&style=for-the-badge&label=CI" alt="CI">
  <img src="https://img.shields.io/github/license/VeteranBoLuo/light-note?style=for-the-badge&color=00a884" alt="license">
  <img src="https://img.shields.io/badge/Vue_3-4FC08D?style=for-the-badge&logo=vuedotenv&logoColor=white" alt="Vue">
</p>

<h1 align="center">📦 轻笺 · LightNote</h1>

<p align="center">
  <b>ブックマーク・ノート・タスク・クラウドファイルをまとめる無料オンラインサービス</b>
  <br>
  <sub>ブックマーク · ノート · クラウドファイル · タスク · AI アシスタント · MCP エージェント連携 · デバイス間同期</sub>
</p>

<p align="center">
  <a href="https://boluo66.top">
    <img src="https://img.shields.io/badge/🚀_無料でオンライン利用_→_boluo66.top-615ced?style=for-the-badge&logoColor=white" alt="無料でオンライン利用">
  </a>
</p>

<p align="center">
  <a href="README.md"><img src="https://img.shields.io/badge/%E7%AE%80%E4%BD%93%E4%B8%AD%E6%96%87-555?style=for-the-badge" alt="简体中文"></a>
  <a href="README.en.md"><img src="https://img.shields.io/badge/English-555?style=for-the-badge" alt="English"></a>
  <img src="https://img.shields.io/badge/%E6%97%A5%E6%9C%AC%E8%AA%9E-615ced?style=for-the-badge" alt="日本語">
  <a href="README.ko.md"><img src="https://img.shields.io/badge/%ED%95%9C%EA%B5%AD%EC%96%B4-555?style=for-the-badge" alt="한국어"></a>
</p>

---

### こんなこと、毎日起きていませんか？

❝ 良い記事を見つけた → ブラウザのお気に入りに保存 → **二度と開かない** ❞  
❝ メモがメモアプリ・Notion・ローカル txt に散らばって → **見つからない** ❞  
❝ 仕事のファイルがチャットで届き、クラウドを行き来 → **あちこち移動ばかり** ❞  

**LightNote はそれらを一箇所にまとめます。** ブックマークは自動取得、メモは手軽に記録、ファイルはクラウド保存、タスクは予定に沿って進行。統一タグで資料をつなぎます。
ブラウザを開けばすぐ使えます。ホステッドサービスは現在**無料で利用可能**で、デプロイは不要です。

<p align="center">
  <a href="https://boluo66.top"><b>👉 試してみる → boluo66.top</b></a>
</p>

---

## 機能ひとめ

**📌 ブックマーク管理**  
リンクを貼るだけでタイトル・説明・アイコンを自動取得。左にタグツリー、右にカードウォール、複数タグでの絞り込み。

<p align="center">
  <img src="apps/web/public/screenshots/bookmark-1800.webp" alt="ブックマーク管理" width="70%" style="border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.15)" />
</p>

---

**📝 ノートライブラリ**  
リッチテキスト｜Markdown の 2 モード編集に対応し、リアルタイムで切り替え可能。文章・画像・表・コードブロック、多階層フォルダ、カード / リストの 2 ビュー、PDF 書き出し、モバイル編集にも対応。

<p align="center">
  <img src="apps/web/public/screenshots/note1-1800.webp" alt="ノートライブラリ" width="70%" style="border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.15)" />
</p>

---

**☁️ クラウドスペース**

フォルダとファイル形式ごとに資料をまとめて管理。アップロード、検索、オンラインプレビュー、ドラッグ＆ドロップ整理、一括操作、統一タグに対応しています。ストレージ使用量もひと目で確認でき、よく使うファイルへ複数のデバイスからアクセスできます。

<p align="center">
  <img src="apps/web/public/screenshots/cloud-space-1800.webp" alt="クラウドスペース" width="70%" style="border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.15)" />
</p>

---

**✅ タスク管理**

集めた資料を次のアクションにつなげます。リスト・アジェンダ・カレンダーの 3 表示に対応し、優先度、期限、単発または定期リマインダー、繰り返しタスク、チェックリストを設定できます。ブックマーク、ノート、ファイルとの関連付けにも対応しています。

<p align="center">
  <img src="apps/web/public/screenshots/todo.webp" alt="タスク管理" width="70%" style="border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.15)" />
</p>

---

**🔍 グローバル検索**  
ブックマーク・ノート・ファイル・タグ・タスクをまとめて横断検索。キーワード + タグの絞り込みで数秒で発見。

<p align="center">
  <img src="apps/web/public/screenshots/search.png" alt="グローバル検索" width="70%" style="border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.15)" />
</p>

---

**🔌 AI エージェント連携（MCP）**

LightNote を Codex や WorkBuddy などの MCP 対応エージェントに接続できます。チャットから自分のノート、ブックマーク、クラウドファイルを探したり、ノートやタスクの作成を頼んだりできます。接続したら、新しいチャットで「LightNote のクラウドストレージをどれくらい使っていますか？」と聞いてみてください。

ログイン後、設定のエージェント連携画面でアクセスを許可します。自動設定用の指示をコピーするか、画面の画像付きガイドに沿って手動で設定できます。アクセス許可はいつでも取り消せます。

[コミュニティのエージェント接続ガイド（中国語）](https://boluo66.top/community/posts/4251bc9b-6c2c-4b0b-b00c-7641b5fbff73?from=/community/feed)

---

**🧭 さらに広がるワークスペース**

毎日のワークスペースで作業を進め、リソースセンターで資料をまとめ、整理センター、タグ管理、成長システム、コミュニティチャットへつなげます。

<table>
  <tr>
    <td align="center" width="50%"><b>ワークスペース</b><br><img src="apps/web/public/screenshots/work.png" alt="LightNote ワークスペース" width="100%" /></td>
    <td align="center" width="50%"><b>リソースセンター</b><br><img src="apps/web/public/screenshots/resource.png" alt="LightNote リソースセンター" width="100%" /></td>
  </tr>
  <tr>
    <td align="center" width="50%"><b>整理センター</b><br><img src="apps/web/public/screenshots/organize.png" alt="LightNote 整理センター" width="100%" /></td>
    <td align="center" width="50%"><b>タグ管理</b><br><img src="apps/web/public/screenshots/tag-manage.png" alt="LightNote タグ管理" width="100%" /></td>
  </tr>
  <tr>
    <td align="center" width="50%"><b>成長センター</b><br><img src="apps/web/public/screenshots/growth.png" alt="LightNote 成長センター" width="100%" /></td>
    <td align="center" width="50%"><b>コミュニティチャット</b><br><img src="apps/web/public/screenshots/talk.png" alt="LightNote コミュニティチャット" width="100%" /></td>
  </tr>
</table>

---

**💡 [LightNote を共に育てる](https://boluo66.top/co-build)**

ユーザーからの提案、開発者の返信、実際の進捗を公開しています。計画中・開発中・リリース済みの要望を確認でき、ログイン後は提案の投稿や投票もできます。

<p align="center">
  <img src="apps/web/public/screenshots/require-1800.webp" alt="LightNote を共に育てる" width="70%" style="border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.15)" />
</p>

---

**その他の機能** 🌱 成長システム（チェックイン / ポイント / 実績） · 📚 ナレッジベース · 🕸️ 関係グラフ · 🔗 ノート共有 · 🌙 ダーク / ライトテーマ · 📱 モバイル対応 · 🌐 多言語（中 / 英） · 🗑️ ゴミ箱 · 🏷️ 統一タグ · 🛡️ セキュリティセンター

---

## LightNote の使いどころ

ブックマーク、ノート、クラウドファイル、タスクを一つのアカウントにまとめます。タグや検索で資料を見つけ直し、編集や次の作業を続けられます。

基本の資料管理機能は無料です。AI とクラウド容量には利用上限があり、追加リソースはサービス内ストアの説明に従います。既存の無料機能を使うために支援する必要はありません。

---

## ⚡ 使い始める

1. **[boluo66.top](https://boluo66.top)** を開く
2. 自分のアカウントを登録、またはログイン
3. 自分の資料を一つ保存して開き、保存結果を確認。次回は名前で探して続きを進める

[保存・検索・ブラウザ拡張の入門ガイド（中国語）](docs/getting-started.md)

デスクトップ + モバイル対応、データはクラウド同期。どこにいても付いてくる。

<p align="center">
  <img src="apps/web/public/screenshots/mobile-900.webp" alt="モバイルのライト / ダークテーマ" width="58%" style="border-radius:12px;box-shadow:0 4px 16px rgba(0,0,0,.15)" />
</p>

---

## 🛠️ 技術スタック

フロントエンド · Vue 3 · TypeScript · Pinia · Vite · TinyMCE · AntV  
バックエンド · Node.js · Express · MySQL  
デプロイ · Huawei Cloud · Nginx · PM2 · OBS オブジェクトストレージ

---

## 💻 ソースコードと開発者向け情報

LightNote はまず、一般ユーザー向けのオンラインサービスです。同時に、実装の透明性、問題報告、コミュニティからの改善提案のためにソースコードを公開しています。

- **LightNote を使いたい場合：** **[boluo66.top](https://boluo66.top)** にアクセスしてください。サーバーや環境設定は不要です。
- **開発に参加したい場合：** **[コントリビューションガイド](CONTRIBUTING.md)** と **[開発ドキュメント](docs/development.md)** を参照してください。
- **自分でデプロイしたい場合：** 本番環境にはデータベース、オブジェクトストレージ、キャッシュ、メール、外部 AI サービスが必要です。現在、初心者向けのワンクリック自ホスティング環境は提供していません。

ソースコードは [MIT License](LICENSE) で公開されています。ホステッドサービスのストレージ、AI 機能、利用上限はサービス内の案内に従います。

---

<p align="center">
  <a href="https://boluo66.top">
    <img src="https://img.shields.io/badge/🌐_ライブデモ-615ced?style=for-the-badge&logoColor=white" alt="ライブデモ">
  </a>
  <br><br>
  気に入ったら → ⭐ <b>Star</b> で応援を
  <br>
  アイデアがあれば → <a href="https://github.com/VeteranBoLuo/light-note/issues">Issue</a> または <a href="CONTRIBUTING.md">コントリビューションガイド</a> へ
  <br>
  <sub>Star の一つひとつが夜更けのコーディングの励みになります ✨</sub>
</p>
