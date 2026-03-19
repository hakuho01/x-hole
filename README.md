# X-Hole

Twitter(X)の投稿を貼ると、AI（Gemini）が論破してくれるWebサービスです。

## ローカルで動かす

1. 依存関係を入れる  
   `npm install`

2. 環境変数を設定  
   `.env` に `GEMINI_API_KEY=あなたのキー` を書く（`.env.example` をコピーして編集）

3. 起動  
   `npm start` または `npm run dev`（変更の自動リロード）

4. ブラウザで `http://localhost:3000` を開く

## Railway にデプロイする

1. [Railway](https://railway.app) でプロジェクトを作成し、このリポジトリを GitHub から接続する（または CLI で `railway up`）。

2. 環境変数を設定する  
   Railway のダッシュボード → 対象サービス → Variables で次を追加:  
   - `GEMINI_API_KEY` = 発行した Gemini API キー

3. デプロイ  
   - GitHub 連携なら push で自動デプロイ  
   - CLI なら `railway up`

4. ポート  
   アプリは `process.env.PORT` を使うので、Railway が自動で割り当てます。設定不要です。

## 注意

- URL入力時は、サーバー側で公開埋め込み向けエンドポイントから本文取得を試みます（取得不可な投稿は手動コピペしてください）。
- 画面上ではURLをもとにツイート埋め込み表示を行います。
- API キーはサーバー側の環境変数のみで使い、フロントには出しません。
