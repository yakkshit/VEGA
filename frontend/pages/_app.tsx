import "@/styles/globals.css";
import type { AppProps } from "next/app";
import Head from "next/head";

export default function App({ Component, pageProps }: AppProps) {
  return (
    <>
      <Head>
        <meta name="viewport" content="width=device-width, initial-scale=1" />
        <title>VEGA: Fast Grounded Robotics Reasoning</title>
        <meta
          name="description"
          content="A unified, hallucination-free multimodal AI framework for edge robotics."
        />
        <meta property="og:type" content="website" />
        <meta property="og:site_name" content="VEGA Framework" />
        <meta property="og:title" content="VEGA: Fast Grounded Robotics Reasoning" />
        <meta
          property="og:description"
          content="A unified, hallucination-free multimodal AI framework for edge robotics."
        />
        <meta name="twitter:card" content="summary_large_image" />
        <meta name="twitter:title" content="VEGA: Fast Grounded Robotics Reasoning" />
        <meta
          name="twitter:description"
          content="A unified, hallucination-free multimodal AI framework for edge robotics."
        />
      </Head>
      <Component {...pageProps} />
    </>
  );
}
