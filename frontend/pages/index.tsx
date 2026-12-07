import Head from "next/head";
import { VegaDashboard } from "@/components/VegaDashboard";

export default function Home() {
  return (
    <>
      <Head>
        <title>VEGA | Fast Grounded Robotics Reasoning</title>
        <meta
          name="description"
          content="A unified, hallucination-free multimodal AI framework for edge robotics. Sub-millisecond latency, zero hallucinations."
        />
        <meta property="og:title" content="VEGA | Fast Grounded Robotics Reasoning" />
        <meta
          property="og:description"
          content="A unified, hallucination-free multimodal AI framework for edge robotics. Sub-millisecond latency, zero hallucinations."
        />
        <meta property="og:type" content="website" />
      </Head>
      <VegaDashboard />
    </>
  );
}
