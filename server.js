require('dotenv').config();
const express = require('express');
const path = require('path');
const { GoogleGenerativeAI } = require('@google/generative-ai');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

const genAI = process.env.GEMINI_API_KEY
  ? new GoogleGenerativeAI(process.env.GEMINI_API_KEY)
  : null;

const REFUTE_PROMPT = `あなたは論理的で説得力のある「論破」の専門家です。
以下のTwitter(X)の投稿（またはその内容）を、根拠を示しながら論破してください。

ルール:
- 感情的にならず、事実・データ・論理に基づいて反論する
- 具体的な反例や矛盾点を指摘する
- 結論を簡潔にまとめる
- 日本語で回答する
- 過度に攻撃的にならない

投稿内容:
`;

function extractTweetId(url) {
  if (!url) return null;
  const match = String(url).match(/(?:x\.com|twitter\.com)\/[^/]+\/status\/(\d+)/i);
  return match ? match[1] : null;
}

const FETCH_OPTIONS = {
  headers: {
    'User-Agent':
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
    'Accept': 'text/html,application/xhtml+xml',
    'Accept-Language': 'ja,en-US;q=0.9,en;q=0.8',
  },
  redirect: 'follow',
};

/** HTML から og:description または twitter:description を抽出 */
function extractDescriptionFromHtml(html) {
  const og = html.match(/<meta\s+property="og:description"\s+content="([^"]*)"/i);
  if (og) return decodeHtmlEntities(og[1]);
  const tw = html.match(/<meta\s+name="twitter:description"\s+content="([^"]*)"/i);
  if (tw) return decodeHtmlEntities(tw[1]);
  return null;
}

function decodeHtmlEntities(str) {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#x27;/g, "'")
    .trim();
}

function extractScreenNameAndId(url) {
  if (!url) return null;
  const match = String(url).match(/(?:x\.com|twitter\.com)\/([^/]+)\/status\/(\d+)/i);
  return match ? { screenName: match[1], id: match[2] } : null;
}

async function fetchTweetTextFromUrl(url) {
  const parsed = extractScreenNameAndId(url);
  if (!parsed) return null;
  const { screenName, id: tweetId } = parsed;

  // 1) FixTweet API（公開ツイートで安定、APIキー不要）
  try {
    const fxUrl = `https://api.fxtwitter.com/${screenName}/status/${tweetId}`;
    const res = await fetch(fxUrl, FETCH_OPTIONS);
    if (res.ok) {
      const data = await res.json();
      const text = (data?.tweet?.text || '').trim();
      if (text) return text;
    }
  } catch (err) {
    console.error('fetchTweetTextFromUrl fxtwitter:', err.message);
  }

  // 2) syndication（埋め込み用JSON）
  try {
    const syndUrl = `https://cdn.syndication.twimg.com/tweet-result?id=${tweetId}&lang=ja`;
    const res = await fetch(syndUrl, FETCH_OPTIONS);
    if (res.ok) {
      const data = await res.json();
      const text = (data?.text || '').trim();
      if (text) return text;
    }
  } catch (_) {}

  // 3) x.com ページを取得し、og:description から本文を取得
  const normalizedUrl = url.startsWith('http') ? url : `https://${url}`;
  try {
    const res = await fetch(normalizedUrl, FETCH_OPTIONS);
    if (res.ok) {
      const html = await res.text();
      const desc = extractDescriptionFromHtml(html);
      if (desc) return desc;
    }
  } catch (err) {
    console.error('fetchTweetTextFromUrl page fetch:', err.message);
  }

  // 4) oEmbed API の html からテキストを抽出
  try {
    const oembedUrl = `https://publish.twitter.com/oembed?url=${encodeURIComponent(normalizedUrl)}`;
    const res = await fetch(oembedUrl, FETCH_OPTIONS);
    if (res.ok) {
      const data = await res.json();
      const raw = data?.html || '';
      const text = raw.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
      if (text.length > 5) return text;
    }
  } catch (err) {
    console.error('fetchTweetTextFromUrl oembed:', err.message);
  }

  return null;
}

app.post('/api/refute', async (req, res) => {
  const { url, text } = req.body || {};
  let content = (text || '').trim();

  if (!genAI) {
    return res.status(503).json({
      error: 'GEMINI_API_KEY が設定されていません。サーバー管理者に連絡してください。',
    });
  }

  try {
    if (!content && url) {
      content = await fetchTweetTextFromUrl(url);
    }

    if (!content) {
      return res.status(400).json({
        error: 'このURLからツイート本文を取得できませんでした。別のURLをお試しください。',
      });
    }

    const model = genAI.getGenerativeModel({ model: 'gemini-2.5-flash' });
    const prompt = REFUTE_PROMPT + (url ? `[URL: ${url}]\n\n` : '') + content;
    const result = await model.generateContent(prompt);
    const response = result.response;
    const refutation = response.text();

    res.json({
      refutation,
      url: url || null,
    });
  } catch (err) {
    console.error('Gemini API error:', err);
    const message =
      err.message?.includes('API_KEY') || err.message?.includes('429')
        ? 'APIキーの確認か、利用制限をご確認ください。'
        : '論破の生成に失敗しました。しばらくしてから再試行してください。';
    res.status(500).json({ error: message });
  }
});

app.get('/api/health', (req, res) => {
  res.json({ ok: true });
});

app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

app.listen(PORT, () => {
  console.log(`X-Hole listening on port ${PORT}`);
});
