import axios from "axios";
import { config } from "./config.js";

export interface Tweet {
  id: string;
  text: string;
  createdAt: string;
  likeCount: number;
  retweetCount: number;
  replyCount: number;
}

export interface TraderTweets {
  traderName: string;
  userName: string;
  tweets: Tweet[];
  error?: string;
}

export async function fetchUserLastTweets(
  userName: string,
  count = 5
): Promise<Tweet[]> {
  console.log(`[twitter] fetching tweets for @${userName}`);
  const res = await axios.get("https://api.twitterapi.io/twitter/user/last_tweets", {
    headers: { "X-API-Key": config.twitter.apiKey },
    params: { userName, cursor: "" },
  });

  console.log(`[twitter] @${userName} raw response:`, JSON.stringify(res.data).slice(0, 600));

  if (res.data.status !== "success") {
    throw new Error(res.data.message ?? "Twitter API error");
  }

  // Handle different possible response shapes
  const rawTweets: any[] =
    res.data.tweets ??
    res.data.data?.tweets ??
    res.data.data ??
    res.data.timeline ??
    [];

  console.log(`[twitter] @${userName} resolved tweets array length=${rawTweets.length}`);

  const tweets: Tweet[] = rawTweets.slice(0, count).map((t: any) => ({
    id: t.id ?? t.tweet_id,
    text: t.text ?? t.full_text,
    createdAt: t.createdAt ?? t.created_at,
    likeCount: t.likeCount ?? t.favorite_count ?? 0,
    retweetCount: t.retweetCount ?? t.retweet_count ?? 0,
    replyCount: t.replyCount ?? t.reply_count ?? 0,
  }));

  return tweets;
}

export async function fetchAllTraderTweets(
  traders: { name: string; userName: string }[]
): Promise<TraderTweets[]> {
  const results = await Promise.allSettled(
    traders.map(async (trader) => {
      const tweets = await fetchUserLastTweets(trader.userName, 5);
      return { traderName: trader.name, userName: trader.userName, tweets };
    })
  );

  return results.map((result, i) => {
    if (result.status === "fulfilled") return result.value;
    return {
      traderName: traders[i]!.name,
      userName: traders[i]!.userName,
      tweets: [],
      error: (result.reason as Error).message,
    };
  });
}
