import type { TraderTweets } from "./twitter.js";

const BULLISH_KEYWORDS = [
  "bull", "bullish", "buy", "long", "breakout", "moon", "pump",
  "bounce", "accumulate", "btfd", "dip", "rally", "run", "upside",
  "support", "target", "higher", "up", "bottom", "ath", "green",
  "reversal", "confirm", "hold", "hodl", "bags", "rip",
];

const BEARISH_KEYWORDS = [
  "bear", "bearish", "sell", "short", "dump", "crash", "correction",
  "down", "downside", "top", "distribution", "exit", "stop", "resist",
  "rejection", "lower", "red", "capitulation", "breakdown", "drop",
  "fade", "overextended", "blow off", "double top",
];

export type Sentiment = "Bullish" | "Bearish" | "Neutral";

export interface TweetSentiment {
  text: string;
  sentiment: Sentiment;
  score: number; // positive = bullish, negative = bearish
}

export interface TraderSentiment {
  traderName: string;
  userName: string;
  overallSentiment: Sentiment;
  score: number;
  bullishCount: number;
  bearishCount: number;
  neutralCount: number;
  tweetSentiments: TweetSentiment[];
  error?: string;
}

export interface MarketSentiment {
  market: string;
  overallSentiment: Sentiment;
  score: number;
  bullishTraders: string[];
  bearishTraders: string[];
  neutralTraders: string[];
}

function analyzeTweetSentiment(text: string): TweetSentiment {
  const lower = text.toLowerCase();
  let score = 0;

  for (const kw of BULLISH_KEYWORDS) {
    const regex = new RegExp(`\\b${kw}\\b`, "gi");
    const matches = lower.match(regex);
    if (matches) score += matches.length;
  }

  for (const kw of BEARISH_KEYWORDS) {
    const regex = new RegExp(`\\b${kw}\\b`, "gi");
    const matches = lower.match(regex);
    if (matches) score -= matches.length;
  }

  const sentiment: Sentiment =
    score > 0 ? "Bullish" : score < 0 ? "Bearish" : "Neutral";

  return { text, sentiment, score };
}

export function analyzeTraderSentiment(data: TraderTweets): TraderSentiment {
  if (data.error || data.tweets.length === 0) {
    return {
      traderName: data.traderName,
      userName: data.userName,
      overallSentiment: "Neutral",
      score: 0,
      bullishCount: 0,
      bearishCount: 0,
      neutralCount: 0,
      tweetSentiments: [],
      error: data.error,
    };
  }

  const tweetSentiments = data.tweets.map((t) =>
    analyzeTweetSentiment(t.text)
  );

  const totalScore = tweetSentiments.reduce((acc, t) => acc + t.score, 0);
  const avgScore = totalScore / tweetSentiments.length;

  const bullishCount = tweetSentiments.filter((t) => t.sentiment === "Bullish").length;
  const bearishCount = tweetSentiments.filter((t) => t.sentiment === "Bearish").length;
  const neutralCount = tweetSentiments.filter((t) => t.sentiment === "Neutral").length;

  const overallSentiment: Sentiment =
    avgScore > 0.2 ? "Bullish" : avgScore < -0.2 ? "Bearish" : "Neutral";

  return {
    traderName: data.traderName,
    userName: data.userName,
    overallSentiment,
    score: Math.round(avgScore * 10) / 10,
    bullishCount,
    bearishCount,
    neutralCount,
    tweetSentiments,
  };
}

export function aggregateMarketSentiment(
  traderSentiments: TraderSentiment[],
  market: string
): MarketSentiment {
  // Filter traders who mentioned the market
  const relevant = traderSentiments.filter((ts) =>
    ts.tweetSentiments.some((t) =>
      t.text.toUpperCase().includes(market.toUpperCase())
    )
  );

  const pool = relevant.length > 0 ? relevant : traderSentiments;

  const bullishTraders = pool
    .filter((t) => t.overallSentiment === "Bullish")
    .map((t) => t.traderName);
  const bearishTraders = pool
    .filter((t) => t.overallSentiment === "Bearish")
    .map((t) => t.traderName);
  const neutralTraders = pool
    .filter((t) => t.overallSentiment === "Neutral")
    .map((t) => t.traderName);

  const avgScore =
    pool.reduce((acc, t) => acc + t.score, 0) / (pool.length || 1);

  const overallSentiment: Sentiment =
    avgScore > 0.2 ? "Bullish" : avgScore < -0.2 ? "Bearish" : "Neutral";

  return {
    market,
    overallSentiment,
    score: Math.round(avgScore * 10) / 10,
    bullishTraders,
    bearishTraders,
    neutralTraders,
  };
}

export function sentimentEmoji(s: Sentiment): string {
  if (s === "Bullish") return "🟢";
  if (s === "Bearish") return "🔴";
  return "⚪";
}
