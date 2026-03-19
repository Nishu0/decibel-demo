import { OpenRouter } from "@openrouter/sdk";
import { config, MARKETS } from "./config.js";
import type { TraderTweets } from "./twitter.js";

const openRouter = new OpenRouter({
  apiKey: config.openRouter.apiKey,
  httpReferer: config.openRouter.siteUrl,
  xTitle: config.openRouter.siteName,
});

export type Sentiment = "Bullish" | "Bearish" | "Neutral";

export interface TraderSentiment {
  traderName: string;
  userName: string;
  overallSentiment: Sentiment;
  score: number;        // -10 (very bearish) to +10 (very bullish)
  reasoning: string;
  marketSentiments: Record<string, Sentiment | "NotMentioned">;
  tweetCount: number;
  error?: string;
}

export interface MarketSentiment {
  market: string;
  overallSentiment: Sentiment;
  score: number;
  reasoning: string;
  bullishTraders: string[];
  bearishTraders: string[];
  neutralTraders: string[];
}

interface AIResponse {
  overall: Sentiment;
  score: number;
  reasoning: string;
  markets: Record<string, Sentiment | "NotMentioned">;
}

const SYSTEM_PROMPT = `You are an expert crypto market analyst specializing in sentiment analysis of professional crypto traders' tweets.

Analyze the provided tweets and return a JSON object with this exact structure:
{
  "overall": "Bullish" | "Bearish" | "Neutral",
  "score": <integer from -10 to +10 where -10 = extremely bearish, 0 = neutral, +10 = extremely bullish>,
  "reasoning": "<1-2 sentence summary of why this trader is bullish/bearish/neutral>",
  "markets": {
    "BTC": "Bullish" | "Bearish" | "Neutral" | "NotMentioned",
    "ETH": "Bullish" | "Bearish" | "Neutral" | "NotMentioned",
    "APT": "Bullish" | "Bearish" | "Neutral" | "NotMentioned"
  }
}

Guidelines:
- Consider context, sarcasm, and irony carefully
- Distinguish between price predictions and general commentary
- A "dip buy" post is bullish even if describing a price drop
- "Taking profit" can be neutral-to-bearish depending on context
- Weight recent tweets more heavily
- Respond with ONLY valid JSON, no markdown or explanation`;

export async function analyzeTraderSentiment(
  data: TraderTweets
): Promise<TraderSentiment> {
  if (data.error || data.tweets.length === 0) {
    return {
      traderName: data.traderName,
      userName: data.userName,
      overallSentiment: "Neutral",
      score: 0,
      reasoning: data.error ?? "No tweets available",
      marketSentiments: {},
      tweetCount: 0,
      error: data.error,
    };
  }

  const tweetBlock = data.tweets
    .map((t, i) => `[${i + 1}] ${t.text}`)
    .join("\n\n");

  const userPrompt =
    `Trader: @${data.userName} (${data.traderName})\n\n` +
    `Recent tweets (${data.tweets.length} total):\n\n${tweetBlock}`;

  console.log(`[sentiment] AI analyzing @${data.userName} (${data.tweets.length} tweets)`);

  try {
    const completion = await openRouter.chat.send({
      chatGenerationParams: {
        model: config.openRouter.model,
        messages: [
          { role: "system", content: SYSTEM_PROMPT },
          { role: "user", content: userPrompt },
        ],
        stream: false,
        temperature: 0.1,
      },
    });

    const raw = (completion as any).choices?.[0]?.message?.content ?? "";
    console.log(`[sentiment] @${data.userName} AI response: ${raw.slice(0, 200)}`);

    // Strip markdown code fences if model wraps in ```json ... ```
    const cleaned = raw.replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/i, "").trim();
    const parsed: AIResponse = JSON.parse(cleaned);

    return {
      traderName: data.traderName,
      userName: data.userName,
      overallSentiment: parsed.overall,
      score: Math.max(-10, Math.min(10, parsed.score)),
      reasoning: parsed.reasoning,
      marketSentiments: parsed.markets ?? {},
      tweetCount: data.tweets.length,
    };
  } catch (err: any) {
    console.error(`[sentiment] AI error for @${data.userName}:`, err.message);
    return {
      traderName: data.traderName,
      userName: data.userName,
      overallSentiment: "Neutral",
      score: 0,
      reasoning: `Analysis failed: ${err.message}`,
      marketSentiments: {},
      tweetCount: data.tweets.length,
      error: err.message,
    };
  }
}

export function aggregateMarketSentiment(
  traderSentiments: TraderSentiment[],
  market: string
): MarketSentiment {
  const valid = traderSentiments.filter((ts) => !ts.error);

  // Prefer traders who explicitly mentioned the market
  const mentioning = valid.filter((ts) => {
    const ms = ts.marketSentiments[market];
    return ms && ms !== "NotMentioned";
  });

  const pool = mentioning.length > 0 ? mentioning : valid;

  const getSentiment = (ts: TraderSentiment): Sentiment => {
    const ms = ts.marketSentiments[market];
    return ms && ms !== "NotMentioned" ? ms : ts.overallSentiment;
  };

  const bullishTraders = pool
    .filter((ts) => getSentiment(ts) === "Bullish")
    .map((ts) => ts.traderName);
  const bearishTraders = pool
    .filter((ts) => getSentiment(ts) === "Bearish")
    .map((ts) => ts.traderName);
  const neutralTraders = pool
    .filter((ts) => getSentiment(ts) === "Neutral")
    .map((ts) => ts.traderName);

  const avgScore =
    pool.reduce((acc, ts) => acc + ts.score, 0) / (pool.length || 1);
  const overallSentiment: Sentiment =
    avgScore > 1 ? "Bullish" : avgScore < -1 ? "Bearish" : "Neutral";

  const reasonings = mentioning
    .slice(0, 3)
    .map((ts) => `${ts.traderName}: ${ts.reasoning}`)
    .join(" | ");

  return {
    market,
    overallSentiment,
    score: Math.round(avgScore * 10) / 10,
    reasoning: reasonings || "Based on overall trader sentiment",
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
