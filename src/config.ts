import "dotenv/config";

export const config = {
  telegram: {
    botToken: process.env.TELEGRAM_BOT_TOKEN!,
  },
  decibel: {
    apiKey: process.env.DECIBEL_API_KEY!,
    privateKey: process.env.WALLET_PRIVATE_KEY!,
    subaccountAddr: process.env.SUBACCOUNT_ADDR!,
    // Netna (mainnet) config
    restBase: "https://api.mainnet.aptoslabs.com/decibel",
    fullnodeUrl: "https://api.netna.aptoslabs.com/v1",
    package: "0x50ead22afd6ffd9769e3b3d6e0e64a2a350d68e8b102c4e72e33d0b8cfdfdb06",
    originHeader: "https://netna-app.decibel.trade/trade",
  },
  twitter: {
    apiKey: process.env.TWITTER_API_KEY!,
  },
  openRouter: {
    apiKey: process.env.OPENROUTER_API_KEY!,
    model: process.env.OPENROUTER_MODEL ?? "anthropic/claude-3.5-haiku",
    siteUrl: process.env.SITE_URL ?? "https://decibel-bot.local",
    siteName: process.env.SITE_NAME ?? "Decibel Trading Bot",
  },
  port: Number(process.env.PORT ?? 3000),
};

export const TRACKED_TRADERS = [
  { name: "Pentoshi", userName: "Pentosh1" },
  { name: "DonAlt", userName: "DonAlt" },
  { name: "SmartContracter", userName: "SmartContracter" },
  { name: "Rekt Capital", userName: "rektcapital" },
  { name: "CryptoCred", userName: "CryptoCred" },
  { name: "CryptoCobain", userName: "CryptoCobain" },
  { name: "Bie", userName: "bie" },
];

export const MARKETS = ["BTC", "ETH", "APT"];
