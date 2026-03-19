import { Telegraf, Context } from "telegraf";
import { config, TRACKED_TRADERS, MARKETS } from "./config.js";
import { fetchAllTraderTweets } from "./twitter.js";
import {
  analyzeTraderSentiment,
  aggregateMarketSentiment,
  sentimentEmoji,
} from "./sentiment.js";
import {
  getTargetMarkets,
  placeOrder,
  fetchOpenPositions,
  fetchOpenOrders,
} from "./decibel.js";

export function createBot() {
  const bot = new Telegraf(config.telegram.botToken);

  // ── /start ─────────────────────────────────────────────────────────────────
  bot.start((ctx) => {
    ctx.reply(
      `👋 *Decibel Trading Bot*\n\n` +
      `Commands:\n` +
      `/markets — Live BTC, ETH, APT prices\n` +
      `/sentiment — CT trader sentiment analysis\n` +
      `/buy <market> <price> <size> — Place buy order\n` +
      `/sell <market> <price> <size> — Place sell order\n` +
      `/positions — Open positions\n` +
      `/orders — Open orders`,
      { parse_mode: "Markdown" }
    );
  });

  // ── /markets ───────────────────────────────────────────────────────────────
  bot.command("markets", async (ctx) => {
    const msg = await ctx.reply("⏳ Fetching market data...");

    try {
      const markets = await getTargetMarkets();

      const lines = markets.map(({ symbol, price }) => {
        if (!price) return `*${symbol}*: N/A`;

        const mark = parseFloat(price.mark_price) / 1e9;
        const oracle = parseFloat(price.oracle_price) / 1e9;
        const funding = (parseFloat(price.funding_rate) / 1e9 * 100).toFixed(4);
        const oi = (parseFloat(price.open_interest) / 1e9).toLocaleString();

        return (
          `*${symbol}*\n` +
          `  Mark: $${mark.toLocaleString(undefined, { maximumFractionDigits: 2 })}\n` +
          `  Oracle: $${oracle.toLocaleString(undefined, { maximumFractionDigits: 2 })}\n` +
          `  Funding: ${funding}%\n` +
          `  OI: ${oi}`
        );
      });

      await ctx.telegram.editMessageText(
        ctx.chat!.id,
        msg.message_id,
        undefined,
        `📊 *Market Prices*\n\n${lines.join("\n\n")}`,
        { parse_mode: "Markdown" }
      );
    } catch (err: any) {
      await ctx.telegram.editMessageText(
        ctx.chat!.id,
        msg.message_id,
        undefined,
        `❌ Failed to fetch markets: ${err.message}`
      );
    }
  });

  // ── /sentiment ─────────────────────────────────────────────────────────────
  bot.command("sentiment", async (ctx) => {
    const msg = await ctx.reply(
      `⏳ Fetching tweets from ${TRACKED_TRADERS.length} CT traders...`
    );

    try {
      const traderTweets = await fetchAllTraderTweets(TRACKED_TRADERS);

      await ctx.telegram.editMessageText(
        ctx.chat!.id, msg.message_id, undefined,
        `⏳ Analysing sentiment with AI for ${traderTweets.length} traders...`
      );

      const traderSentiments = await Promise.all(
        traderTweets.map(analyzeTraderSentiment)
      );

      // Per-trader summary
      const traderLines = traderSentiments.map((ts) => {
        if (ts.error) {
          return `${sentimentEmoji("Neutral")} *${ts.traderName}*: ⚠️ ${ts.error}`;
        }
        return (
          `${sentimentEmoji(ts.overallSentiment)} *${ts.traderName}* (@${ts.userName})\n` +
          `  ${ts.overallSentiment} (score: ${ts.score > 0 ? "+" : ""}${ts.score})\n` +
          `  _${ts.reasoning}_`
        );
      });

      // Per-market aggregation
      const marketLines = MARKETS.map((market) => {
        const ms = aggregateMarketSentiment(traderSentiments, market);
        return (
          `${sentimentEmoji(ms.overallSentiment)} *${ms.market}*: ${ms.overallSentiment} (score: ${ms.score > 0 ? "+" : ""}${ms.score})\n` +
          `  Bulls: ${ms.bullishTraders.join(", ") || "None"}\n` +
          `  Bears: ${ms.bearishTraders.join(", ") || "None"}\n` +
          `  _${ms.reasoning}_`
        );
      });

      const text =
        `📡 *CT Trader Sentiment*\n\n` +
        `*Traders:*\n${traderLines.join("\n")}\n\n` +
        `*Market Sentiment:*\n${marketLines.join("\n\n")}`;

      await ctx.telegram.editMessageText(
        ctx.chat!.id,
        msg.message_id,
        undefined,
        text,
        { parse_mode: "Markdown" }
      );
    } catch (err: any) {
      await ctx.telegram.editMessageText(
        ctx.chat!.id,
        msg.message_id,
        undefined,
        `❌ Sentiment analysis failed: ${err.message}`
      );
    }
  });

  // ── /buy & /sell ───────────────────────────────────────────────────────────
  async function handleOrder(ctx: Context, isBuy: boolean) {
    const text = (ctx.message as any)?.text ?? "";
    const parts = text.trim().split(/\s+/);
    // /buy BTC 95000 0.1
    const [, market, priceStr, sizeStr] = parts;

    if (!market || !priceStr || !sizeStr) {
      const cmd = isBuy ? "buy" : "sell";
      return ctx.reply(
        `Usage: /${cmd} <market> <price> <size>\nExample: /${cmd} BTC 95000 0.1`
      );
    }

    const price = parseFloat(priceStr);
    const size = parseFloat(sizeStr);

    if (isNaN(price) || isNaN(size) || price <= 0 || size <= 0) {
      return ctx.reply("❌ Invalid price or size.");
    }

    const upperMarket = market.toUpperCase();
    if (!MARKETS.includes(upperMarket)) {
      return ctx.reply(`❌ Unsupported market. Available: ${MARKETS.join(", ")}`);
    }

    const msg = await ctx.reply(
      `⏳ Placing ${isBuy ? "BUY" : "SELL"} order: ${size} ${upperMarket} @ $${price}...`
    );

    try {
      const tx = await placeOrder({ marketName: upperMarket, price, size, isBuy });

      await ctx.telegram.editMessageText(
        ctx.chat!.id,
        msg.message_id,
        undefined,
        `✅ *Order Placed!*\n\n` +
        `${isBuy ? "BUY" : "SELL"} ${size} ${upperMarket} @ $${price}\n` +
        `Tx: \`${(tx as any).hash ?? JSON.stringify(tx)}\``,
        { parse_mode: "Markdown" }
      );
    } catch (err: any) {
      await ctx.telegram.editMessageText(
        ctx.chat!.id,
        msg.message_id,
        undefined,
        `❌ Order failed: ${err.message}`
      );
    }
  }

  bot.command("buy", (ctx) => handleOrder(ctx, true));
  bot.command("sell", (ctx) => handleOrder(ctx, false));

  // ── /positions ─────────────────────────────────────────────────────────────
  bot.command("positions", async (ctx) => {
    const msg = await ctx.reply("⏳ Fetching positions...");
    try {
      const positions: any[] = await fetchOpenPositions();
      if (!positions || positions.length === 0) {
        await ctx.telegram.editMessageText(
          ctx.chat!.id, msg.message_id, undefined, "📭 No open positions."
        );
        return;
      }

      const lines = positions.map((p: any) => {
        const size = parseFloat(p.size ?? p.sz) / 1e9;
        const entryPrice = parseFloat(p.entry_price ?? p.entryPx) / 1e9;
        const side = p.is_long ?? p.isLong ? "LONG" : "SHORT";
        return `• *${p.market_name ?? p.marketName}* ${side} ${size} @ $${entryPrice.toLocaleString()}`;
      });

      await ctx.telegram.editMessageText(
        ctx.chat!.id,
        msg.message_id,
        undefined,
        `📈 *Open Positions*\n\n${lines.join("\n")}`,
        { parse_mode: "Markdown" }
      );
    } catch (err: any) {
      await ctx.telegram.editMessageText(
        ctx.chat!.id, msg.message_id, undefined,
        `❌ Failed to fetch positions: ${err.message}`
      );
    }
  });

  // ── /orders ────────────────────────────────────────────────────────────────
  bot.command("orders", async (ctx) => {
    const msg = await ctx.reply("⏳ Fetching open orders...");
    try {
      const orders: any[] = await fetchOpenOrders();
      if (!orders || orders.length === 0) {
        await ctx.telegram.editMessageText(
          ctx.chat!.id, msg.message_id, undefined, "📭 No open orders."
        );
        return;
      }

      const lines = orders.map((o: any) => {
        const price = parseFloat(o.price ?? o.px) / 1e9;
        const size = parseFloat(o.size ?? o.sz) / 1e9;
        const side = o.is_buy ?? o.isBuy ? "BUY" : "SELL";
        return `• *${o.market_name ?? o.marketName}* ${side} ${size} @ $${price.toLocaleString()}`;
      });

      await ctx.telegram.editMessageText(
        ctx.chat!.id,
        msg.message_id,
        undefined,
        `📋 *Open Orders*\n\n${lines.join("\n")}`,
        { parse_mode: "Markdown" }
      );
    } catch (err: any) {
      await ctx.telegram.editMessageText(
        ctx.chat!.id, msg.message_id, undefined,
        `❌ Failed to fetch orders: ${err.message}`
      );
    }
  });

  return bot;
}
