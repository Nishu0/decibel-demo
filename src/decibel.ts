import axios from "axios";
import {
  Aptos,
  AptosConfig,
  Ed25519Account,
  Ed25519PrivateKey,
  Network,
  AccountAddress,
  createObjectAddress,
  MoveString,
} from "@aptos-labs/ts-sdk";
import { config, MARKETS } from "./config.js";

// ─── REST API ────────────────────────────────────────────────────────────────

const restClient = axios.create({
  baseURL: `${config.decibel.restBase}/api/v1`,
  headers: {
    Authorization: `Bearer ${config.decibel.apiKey}`,
    Origin: config.decibel.originHeader,
  },
});

export interface MarketConfig {
  market_name: string;
  market_addr: string;
  px_decimals: number;
  sz_decimals: number;
  tick_size: string;
  lot_size: string;
  min_size: string;
  max_leverage: number;
}

export interface MarketPrice {
  market_name: string;
  oracle_price: string;
  mark_price: string;
  funding_rate: string;
  open_interest: string;
}

export async function fetchMarkets(): Promise<MarketConfig[]> {
  const res = await restClient.get<MarketConfig[]>("/markets");
  return res.data;
}

export async function fetchPrices(): Promise<MarketPrice[]> {
  const res = await restClient.get<MarketPrice[]>("/prices");
  return res.data;
}

export async function getTargetMarkets() {
  const [markets, prices] = await Promise.all([fetchMarkets(), fetchPrices()]);

  return MARKETS.map((symbol) => {
    const mkt = markets.find((m) =>
      m.market_name.toUpperCase().includes(symbol.toUpperCase())
    );
    const price = prices.find((p) =>
      p.market_name.toUpperCase().includes(symbol.toUpperCase())
    );
    return { symbol, market: mkt ?? null, price: price ?? null };
  });
}

// ─── On-Chain Order Placement ─────────────────────────────────────────────────

function buildAptosClient() {
  const aptosConfig = new AptosConfig({
    network: Network.CUSTOM,
    fullnode: config.decibel.fullnodeUrl,
  });
  return new Aptos(aptosConfig);
}

function buildAccount() {
  return new Ed25519Account({
    privateKey: new Ed25519PrivateKey(config.decibel.privateKey),
  });
}

function getMarketAddr(marketName: string): AccountAddress {
  const perpEngineGlobal = createObjectAddress(
    AccountAddress.fromString(config.decibel.package),
    new TextEncoder().encode("GlobalPerpEngine")
  );
  const marketNameBytes = new MoveString(marketName).bcsToBytes();
  return createObjectAddress(perpEngineGlobal, marketNameBytes);
}

export interface PlaceOrderParams {
  marketName: string;    // e.g. "BTC", "ETH", "APT"
  price: number;         // human-readable price (e.g. 95000)
  size: number;          // human-readable size (e.g. 0.1)
  isBuy: boolean;
  timeInForce?: 0 | 1 | 2; // 0=GTC, 1=PostOnly, 2=IOC
  isReduceOnly?: boolean;
}

const DECIMALS = 1_000_000_000; // 9 decimals

export async function placeOrder(params: PlaceOrderParams) {
  const aptos = buildAptosClient();
  const account = buildAccount();
  const subaccountAddr = config.decibel.subaccountAddr;

  const marketAddr = getMarketAddr(params.marketName);
  const priceChain = BigInt(Math.round(params.price * DECIMALS));
  const sizeChain = BigInt(Math.round(params.size * DECIMALS));

  const transaction = await aptos.transaction.build.simple({
    sender: account.accountAddress,
    data: {
      function: `${config.decibel.package}::dex_accounts_entry::place_order_to_subaccount`,
      typeArguments: [],
      functionArguments: [
        subaccountAddr,
        marketAddr.toString(),
        priceChain,
        sizeChain,
        params.isBuy,
        params.timeInForce ?? 0,
        params.isReduceOnly ?? false,
        null, // clientOrderId
        null, // stopPrice
        null, // tpTriggerPrice
        null, // tpLimitPrice
        null, // slTriggerPrice
        null, // slLimitPrice
        null, // builderAddress
        null, // builderFees
      ],
    },
  });

  const senderAuthenticator = aptos.transaction.sign({ signer: account, transaction });
  const pending = await aptos.transaction.submit.simple({
    transaction,
    senderAuthenticator,
  });
  const executed = await aptos.waitForTransaction({ transactionHash: pending.hash });
  return executed;
}

export async function fetchOpenPositions() {
  const res = await restClient.get("/account_positions", {
    params: { address: config.decibel.subaccountAddr },
  });
  return res.data;
}

export async function fetchOpenOrders() {
  const res = await restClient.get("/open_orders", {
    params: { address: config.decibel.subaccountAddr },
  });
  return res.data;
}
