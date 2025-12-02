"use client";

import { useEffect, useState, useMemo } from "react";
import {
  Play,
  RotateCw,
  MessageSquare,
  Hand,
  ChevronLeft,
  ChevronRight,
  Loader2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Field = { label: string; value: string };
type LayerId = "application" | "transport" | "network" | "link";

function simpleHash(str: string): number {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    const char = str.charCodeAt(i);
    hash = (hash << 5) - hash + char;
    hash = hash & hash;
  }
  return Math.abs(hash);
}

function calculatePayloadSize(message: string): number {
  return new TextEncoder().encode(message).length;
}

function generateSourcePort(message: string): string {
  const hash = simpleHash(message);
  return String(49152 + (hash % 16384));
}

function generateDestinationPort(message: string): string {
  const hash = simpleHash(message + "dest");
  const ports = [80, 443, 8080, 3000, 5000, 8000];
  return String(ports[hash % ports.length]);
}

function generateSequenceNumber(message: string): string {
  const hash = simpleHash(message);
  return String(1000 + (hash % 9000));
}

function generateAckNumber(message: string): string {
  const hash = simpleHash(message + "ack");
  return String(4000 + (hash % 5000));
}

function generateChecksum(message: string): string {
  const hash = simpleHash(message + "checksum");
  return `0x${(hash % 0xffff).toString(16).toUpperCase().padStart(4, "0")}`;
}

function generateSourceIP(message: string): string {
  const hash = simpleHash(message);
  const third = hash % 255;
  const fourth = (hash >> 8) % 255;
  return `192.168.${third}.${fourth}`;
}

function generateDestIP(message: string): string {
  const hash = simpleHash(message + "destip");
  const parts = [
    142 + (hash % 10),
    250 - (hash % 5),
    190 + (hash % 10),
    142 + (hash % 100),
  ];
  return parts.join(".");
}

function generateTTL(message: string): string {
  const hash = simpleHash(message);
  const ttls = [64, 128, 255];
  return String(ttls[hash % ttls.length]);
}

function generateMAC(message: string, isSource: boolean): string {
  const hash = simpleHash(message + (isSource ? "src" : "dest"));
  const bytes = [];
  for (let i = 0; i < 6; i++) {
    bytes.push(
      ((hash >> (i * 4)) & 0xff).toString(16).padStart(2, "0").toUpperCase()
    );
  }
  return bytes.join(":");
}

function generateCRC(message: string): string {
  const hash = simpleHash(message + "crc");
  return `0x${(hash % 0xffffffff).toString(16).toUpperCase().padStart(8, "0")}`;
}

function calculateTotalLength(message: string, layer: LayerId): number {
  const payloadSize = calculatePayloadSize(message);
  const headers = {
    application: 0,
    transport: 20,
    network: 20,
    link: 18,
  };
  return payloadSize + headers[layer];
}

type Layer = {
  id: LayerId;
  label: string;
  description: string;
  receiverDescription: string;
  fields: Field[];
  receiverFields: Field[];
  gradient: string;
};

type StageSide = "sender" | "receiver";

type Stage = {
  id: string;
  title: string;
  subtitle: string;
  side: StageSide;
  layerId: LayerId;
  summary: string;
  bullets: string[];
  pduLabel: string;
};

function generateLayers(message: string): Layer[] {
  const payloadSize = calculatePayloadSize(message);
  const sourcePort = generateSourcePort(message);
  const destPort = generateDestinationPort(message);
  const seqNum = generateSequenceNumber(message);
  const ackNum = generateAckNumber(message);
  const checksum = generateChecksum(message);
  const sourceIP = generateSourceIP(message);
  const destIP = generateDestIP(message);
  const ttl = generateTTL(message);
  const sourceMAC = generateMAC(message, true);
  const destMAC = generateMAC(message, false);
  const crc = generateCRC(message);
  const ttlAfterHop = String(parseInt(ttl) - 1);

  return [
    {
      id: "application",
      label: "Application Layer",
      description:
        "The user crafts the message and defines the raw payload that will cross the stack.",
      receiverDescription:
        "The receiver surfaces the payload to the destination app and closes the loop.",
      fields: [
        { label: "Message", value: `"${message}"` },
        { label: "Payload size", value: `${payloadSize} bytes` },
        { label: "PDU format", value: "Data (raw payload)" },
        { label: "Owner", value: "Source application / service" },
      ],
      receiverFields: [
        { label: "Delivered to", value: "Receiver application" },
        { label: "Message", value: `"${message}"` },
        { label: "Payload size", value: `${payloadSize} bytes` },
        { label: "Integrity", value: "Payload intact" },
      ],
      gradient: "from-rose-500/25 via-orange-400/20 to-amber-200/30",
    },
    {
      id: "transport",
      label: "Transport Layer",
      description:
        "Adds TCP headers with ports, sequencing, and reliability metadata.",
      receiverDescription:
        "Parses the TCP header, validates reliability bits, and reassembles clean data.",
      fields: [
        { label: "Protocol", value: "TCP" },
        { label: "Source port", value: sourcePort },
        { label: "Destination port", value: destPort },
        { label: "Seq / Ack", value: `${seqNum} / ${ackNum}` },
        { label: "Checksum", value: checksum },
      ],
      receiverFields: [
        { label: "Protocol", value: "TCP" },
        { label: "Checksum", value: `Validated (${checksum})` },
        { label: "Reassembly", value: "In-order" },
        { label: "Target socket", value: `Receiver:${destPort}` },
      ],
      gradient: "from-emerald-400/10 via-emerald-300/10 to-emerald-100/10",
    },
    {
      id: "network",
      label: "Internet Layer",
      description:
        "Wraps the segment with IP headers for logical routing across networks.",
      receiverDescription:
        "Removes IP metadata, checks TTL, and forwards the datagram upward.",
      fields: [
        { label: "IP version", value: "IPv4" },
        { label: "Source IP", value: sourceIP },
        { label: "Destination IP", value: destIP },
        { label: "TTL", value: ttl },
        {
          label: "Total length",
          value: `${calculateTotalLength(message, "network")} bytes`,
        },
        { label: "Protocol", value: "6 (TCP)" },
      ],
      receiverFields: [
        { label: "TTL", value: `${ttlAfterHop} after hop` },
        { label: "Destination IP", value: `Matched (${destIP})` },
        { label: "Fragmentation", value: "Not required" },
        { label: "Next hop", value: "Transport layer" },
      ],
      gradient: "from-sky-400/10 via-sky-300/10 to-sky-100/10",
    },
    {
      id: "link",
      label: "Link Layer",
      description:
        "Adds MAC addresses, frame type, and CRC before touching the physical medium.",
      receiverDescription:
        "Validates MAC addressing, checks CRC, and hands the datagram to the IP stack.",
      fields: [
        { label: "Source MAC", value: sourceMAC },
        { label: "Destination MAC", value: destMAC },
        { label: "Frame type", value: "Ethernet II" },
        { label: "CRC", value: crc },
        {
          label: "Total length",
          value: `${calculateTotalLength(message, "link")} bytes`,
        },
      ],
      receiverFields: [
        { label: "CRC", value: `Valid (${crc})` },
        { label: "Destination MAC", value: `Matched (${destMAC})` },
        { label: "Signal quality", value: "Within tolerance" },
        { label: "Next layer", value: "Internet" },
      ],
      gradient: "from-purple-400/10 via-violet-300/10 to-fuchsia-200/10",
    },
  ];
}

const stageSequence: Stage[] = [
  {
    id: "sender-application",
    title: "Sender • Application Layer",
    subtitle: "Crafting the payload",
    side: "sender",
    layerId: "application",
    summary:
      "The originating app packages the user message as raw data that upstream layers will encapsulate.",
    bullets: [
      "Defines payload boundaries and serialization preferences.",
      "Ensures the data is encoding-friendly before transport.",
      "Hands pure bytes to the transport entry point.",
    ],
    pduLabel: "Application data (payload)",
  },
  {
    id: "sender-transport",
    title: "Sender • Transport Layer",
    subtitle: "Creating the segment",
    side: "sender",
    layerId: "transport",
    summary:
      "TCP encapsulates the payload with ports, sequencing, and reliability metadata.",
    bullets: [
      "Chooses ephemeral and destination ports for the session.",
      "Adds sequence and acknowledgment numbers for ordering.",
      "Calculates checksum and sets control flags.",
    ],
    pduLabel: "TCP segment",
  },
  {
    id: "sender-network",
    title: "Sender • Internet Layer",
    subtitle: "Building the datagram",
    side: "sender",
    layerId: "network",
    summary:
      "IP adds logical addressing, TTL, and routing metadata to reach the remote network.",
    bullets: [
      "Attaches source/destination IP addresses.",
      "Defines TTL to avoid loops across the internet.",
      "Selects fragmentation strategy and identifies protocol 6 (TCP).",
    ],
    pduLabel: "IP datagram",
  },
  {
    id: "sender-link",
    title: "Sender • Link Layer",
    subtitle: "Framing for the medium",
    side: "sender",
    layerId: "link",
    summary:
      "The NIC wraps the datagram into an Ethernet frame, adds MAC addresses, and emits the signal.",
    bullets: [
      "Prepends destination and source MAC addresses.",
      "Defines the EtherType for IPv4 and adds padding if required.",
      "Calculates CRC to detect line noise during transit.",
    ],
    pduLabel: "Ethernet frame",
  },
  {
    id: "receiver-link",
    title: "Receiver • Link Layer",
    subtitle: "Strip frame details",
    side: "receiver",
    layerId: "link",
    summary:
      "The receiver validates MAC/CRC data and removes the link header to expose the datagram.",
    bullets: [
      "Checks destination MAC to ensure the frame is addressed here.",
      "Runs CRC and discards the frame if corruption is detected.",
      "Hands the clean datagram to the internet layer.",
    ],
    pduLabel: "Datagram (post-link)",
  },
  {
    id: "receiver-network",
    title: "Receiver • Internet Layer",
    subtitle: "Routing metadata removed",
    side: "receiver",
    layerId: "network",
    summary:
      "IP metadata is peeled away so the segment can be forwarded to transport.",
    bullets: [
      "Verifies TTL and decrements hop count.",
      "Validates destination IP equality.",
      "Identifies protocol 6 and forwards to TCP.",
    ],
    pduLabel: "Transport-ready datagram",
  },
  {
    id: "receiver-transport",
    title: "Receiver • Transport Layer",
    subtitle: "Segment validation",
    side: "receiver",
    layerId: "transport",
    summary:
      "TCP reassembles ordered segments, checks checksum, and targets the socket.",
    bullets: [
      "Confirms sequence numbers and handles retransmissions if needed.",
      "Validates checksum to detect corruption in transit.",
      "Strips the TCP header, exposing just the payload.",
    ],
    pduLabel: "Application-ready segment",
  },
  {
    id: "receiver-application",
    title: "Receiver • Application Layer",
    subtitle: "Message delivery",
    side: "receiver",
    layerId: "application",
    summary:
      "The original message is recreated and presented to the consuming experience.",
    bullets: [
      "Routes the payload to the correct user-facing component.",
      "Triggers any business logic required on arrival.",
      "Signals completion of the TCP/IP journey.",
    ],
    pduLabel: "Original message",
  },
];

export default function Home() {
  const totalStages = stageSequence.length;
  const [message, setMessage] = useState("Message from Sender!");
  const [stageIndex, setStageIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isManualMode, setIsManualMode] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [transitionDirection, setTransitionDirection] = useState<
    "forward" | "backward" | null
  >(null);

  const tcpLayers = useMemo(() => generateLayers(message), [message]);

  const currentStage = stageSequence[stageIndex];

  useEffect(() => {
    if (!isPlaying || isManualMode) return;
    const reachedEnd = stageIndex === totalStages - 1;

    const transitionTimeout = setTimeout(() => {
      setIsTransitioning(true);
      setTransitionDirection("forward");
    }, 3500);

    const timeout = setTimeout(() => {
      if (reachedEnd) {
        setIsPlaying(false);
        setIsTransitioning(false);
        setTransitionDirection(null);
      } else {
        setIsTransitioning(false);
        setTransitionDirection(null);
        setStageIndex((prev) => Math.min(prev + 1, totalStages - 1));
      }
    }, 5000);

    return () => {
      clearTimeout(timeout);
      clearTimeout(transitionTimeout);
    };
  }, [isPlaying, stageIndex, totalStages, isManualMode]);

  const triggerFlow = () => {
    setStageIndex(0);
    setIsPlaying(true);
    setIsManualMode(false);
    setIsTransitioning(false);
    setTransitionDirection(null);
  };

  const resetFlow = () => {
    setIsPlaying(false);
    setStageIndex(0);
    setIsManualMode(false);
    setIsTransitioning(false);
    setTransitionDirection(null);
  };

  const toggleManualMode = () => {
    setIsManualMode((prev) => !prev);
    if (isPlaying) {
      setIsPlaying(false);
    }
  };

  const goToStage = (index: number) => {
    const newIndex = Math.max(0, Math.min(index, totalStages - 1));
    const direction = newIndex > stageIndex ? "forward" : "backward";
    setTransitionDirection(direction);
    setIsTransitioning(true);
    setTimeout(() => {
      setStageIndex(newIndex);
      setIsTransitioning(false);
      setTransitionDirection(null);
    }, 300);
  };

  const goToPrevStage = () => {
    setTransitionDirection("backward");
    setIsTransitioning(true);
    setTimeout(() => {
      setStageIndex((prev) => {
        const newIndex = Math.max(0, prev - 1);
        setIsTransitioning(false);
        setTransitionDirection(null);
        return newIndex;
      });
    }, 300);
  };

  const goToNextStage = () => {
    setTransitionDirection("forward");
    setIsTransitioning(true);
    setTimeout(() => {
      setStageIndex((prev) => {
        const newIndex = Math.min(totalStages - 1, prev + 1);
        setIsTransitioning(false);
        setTransitionDirection(null);
        return newIndex;
      });
    }, 300);
  };

  const senderStatus =
    currentStage.side === "sender"
      ? `Encapsulating • ${currentStage.subtitle}`
      : stageIndex >= totalStages / 2
      ? "Transfer complete"
      : "Preparing next layer";

  const receiverStatus =
    currentStage.side === "receiver"
      ? `Decapsulating • ${currentStage.subtitle}`
      : stageIndex < totalStages / 2
      ? "Awaiting frame"
      : "Primed for delivery";

  return (
    <div className="min-h-dvh bg-linear-to-b from-background via-background/70 to-muted/40 text-foreground">
      <main className="mx-auto flex max-w-7xl flex-col gap-12 px-6 py-16">
        <header className="space-y-6 text-center sm:text-left">
          <p className="text-xs font-semibold uppercase tracking-[0.5em] text-muted-foreground">
            TCP/IP simulator • Stage {stageIndex + 1} of {totalStages}
          </p>

          <div className="rounded-2xl border border-border/60 bg-card/80 p-4 shadow-lg shadow-primary/5">
            <label
              htmlFor="message-input"
              className="mb-2 flex items-center gap-2 text-sm font-semibold text-foreground"
            >
              <MessageSquare className="h-4 w-4 text-primary" />
              Message to send
            </label>
            <input
              id="message-input"
              type="text"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Enter your message..."
              className="w-full rounded-lg border border-border/60 bg-background px-4 py-2.5 text-sm text-foreground placeholder:text-muted-foreground focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20 disabled:cursor-not-allowed disabled:opacity-50"
              disabled={isPlaying}
            />
            <p className="mt-2 text-xs text-muted-foreground">
              All protocol values (ports, IPs, MACs, checksums) are calculated
              from this message
            </p>
          </div>

          <div className="flex flex-wrap gap-3">
            <Button
              onClick={toggleManualMode}
              variant={isManualMode ? "default" : "outline"}
              size="lg"
              className="gap-2"
            >
              <Hand className="h-4 w-4" />
              Manual control
            </Button>
            <Button
              onClick={triggerFlow}
              size="lg"
              className="gap-2"
              disabled={isPlaying}
            >
              {isPlaying ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  Playing...
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  Play full flow
                </>
              )}
            </Button>
            <Button
              onClick={resetFlow}
              variant="outline"
              size="lg"
              className="gap-2"
            >
              <RotateCw className="h-4 w-4" />
              Reset
            </Button>
          </div>
        </header>

        <section className="rounded-3xl border border-border/60 bg-card/70 p-6 shadow-2xl shadow-primary/5 backdrop-blur">
          <div className="space-y-12">
            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <p className="text-xs uppercase tracking-[0.4em] text-muted-foreground">
                  Source
                </p>
                <h3 className="text-xl font-semibold">Sender device</h3>
                <span className="ml-auto rounded-full px-4 py-1 text-xs font-semibold bg-emerald-100 text-emerald-700">
                  {senderStatus}
                </span>
              </div>
              <div className="relative grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4 pb-4 lg:grid-flow-row-dense">
                {stageSequence
                  .filter((stage) => stage.side === "sender")
                  .map((stage, index) => {
                    const globalIndex = stageSequence.findIndex(
                      (s) => s.id === stage.id
                    );
                    const layer = tcpLayers.find(
                      (l) => l.id === stage.layerId
                    )!;
                    const isActive = globalIndex === stageIndex;
                    const isCompleted = globalIndex < stageIndex;
                    const shouldShowPacket =
                      isTransitioning &&
                      transitionDirection === "forward" &&
                      globalIndex === stageIndex &&
                      globalIndex < totalStages - 1;
                    const isLastSender = index === 3;

                    return (
                      <div
                        key={stage.id}
                        className={cn(
                          "relative",
                          "col-span-1 md:col-span-1 lg:col-span-2"
                        )}
                      >
                        {shouldShowPacket && !isLastSender && (
                          <div className="absolute -right-6 top-1/2 -translate-y-1/2 z-30 pointer-events-none">
                            <div className="animate-packet-horizontal-right">
                              <div className="h-12 w-12 rounded-full bg-linear-to-br from-rose-500 via-orange-400 to-amber-300 shadow-lg shadow-primary/40 flex items-center justify-center">
                                <div className="h-8 w-8 rounded-full bg-white/90 flex items-center justify-center">
                                  <span className="text-xs font-bold text-primary">
                                    📦
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                        <HorizontalStageCard
                          stage={stage}
                          layer={layer}
                          isActive={isActive}
                          isCompleted={isCompleted}
                          isReceiver={false}
                        />
                      </div>
                    );
                  })}
              </div>
            </div>

            {stageIndex === 3 &&
              isTransitioning &&
              transitionDirection === "forward" && (
                <div className="relative h-20 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8">
                  <div className="hidden lg:block lg:col-start-5 lg:col-span-2 relative">
                    <div className="absolute top-0 left-1/2 -translate-x-1/2 z-30 pointer-events-none">
                      <div className="animate-packet-vertical-down">
                        <div className="h-16 w-16 rounded-full bg-linear-to-br from-rose-500 via-orange-400 to-amber-300 shadow-2xl shadow-primary/50 flex items-center justify-center">
                          <div className="h-12 w-12 rounded-full bg-white/90 flex items-center justify-center">
                            <span className="text-lg">📦</span>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
              )}

            <div className="space-y-3">
              <div className="flex items-center gap-3">
                <p className="text-xs uppercase tracking-[0.4em] text-muted-foreground">
                  Destination
                </p>
                <h3 className="text-xl font-semibold">Receiver device</h3>
                <span className="ml-auto rounded-full px-4 py-1 text-xs font-semibold bg-sky-100 text-sky-700">
                  {receiverStatus}
                </span>
              </div>
              <div className="relative grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-4 pb-4 lg:grid-flow-row-dense">
                {(() => {
                  const receiverStages = stageSequence.filter(
                    (stage) => stage.side === "receiver"
                  );

                  const orderedReceiverStages = [
                    receiverStages.find((s) => s.layerId === "link")!,
                    receiverStages.find((s) => s.layerId === "network")!,
                    receiverStages.find((s) => s.layerId === "transport")!,
                    receiverStages.find((s) => s.layerId === "application")!,
                  ];

                  return orderedReceiverStages.map((stage, index) => {
                    const globalIndex = stageSequence.findIndex(
                      (s) => s.id === stage.id
                    );
                    const layer = tcpLayers.find(
                      (l) => l.id === stage.layerId
                    )!;
                    const isActive = globalIndex === stageIndex;
                    const isCompleted = globalIndex < stageIndex;
                    const shouldShowPacket =
                      isTransitioning &&
                      transitionDirection === "forward" &&
                      globalIndex === stageIndex &&
                      globalIndex < totalStages - 1;
                    const isFirstReceiver = index === 0;

                    const layerPositions: Record<LayerId, string> = {
                      link: "lg:col-start-7",
                      network: "lg:col-start-5",
                      transport: "lg:col-start-3",
                      application: "lg:col-start-1",
                    };

                    return (
                      <div
                        key={stage.id}
                        className={cn(
                          "relative",
                          "col-span-1 md:col-span-1 lg:col-span-2",
                          layerPositions[stage.layerId]
                        )}
                      >
                        {shouldShowPacket && !isFirstReceiver && (
                          <div className="absolute -left-6 top-1/2 -translate-y-1/2 z-30 pointer-events-none">
                            <div className="animate-packet-horizontal-left">
                              <div className="h-12 w-12 rounded-full bg-linear-to-br from-rose-500 via-orange-400 to-amber-300 shadow-lg shadow-primary/40 flex items-center justify-center">
                                <div className="h-8 w-8 rounded-full bg-white/90 flex items-center justify-center">
                                  <span className="text-xs font-bold text-primary">
                                    📦
                                  </span>
                                </div>
                              </div>
                            </div>
                          </div>
                        )}
                        <HorizontalStageCard
                          stage={stage}
                          layer={layer}
                          isActive={isActive}
                          isCompleted={isCompleted}
                          isReceiver={true}
                        />
                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          </div>
        </section>

        <section className="grid gap-6 lg:grid-cols-[1.3fr_0.7fr]">
          <StageNarrative
            stage={currentStage}
            stageIndex={stageIndex}
            totalStages={totalStages}
          />
          <FlowTimeline
            stages={stageSequence}
            currentIndex={stageIndex}
            isPlaying={isPlaying}
          />
        </section>
      </main>

      {isManualMode && (
        <ManualControlPanel
          currentStage={stageIndex}
          totalStages={totalStages}
          onStageSelect={goToStage}
          onPrev={goToPrevStage}
          onNext={goToNextStage}
        />
      )}
    </div>
  );
}

type HorizontalStageCardProps = {
  stage: Stage;
  layer: Layer;
  isActive: boolean;
  isCompleted: boolean;
  isReceiver: boolean;
};

function HorizontalStageCard({
  stage,
  layer,
  isActive,
  isCompleted,
  isReceiver,
}: HorizontalStageCardProps) {
  const detailDescription = isReceiver
    ? layer.receiverDescription
    : layer.description;
  const detailFields = isReceiver ? layer.receiverFields : layer.fields;

  return (
    <div
      className={cn(
        "rounded-2xl border border-border/80 bg-card/80 p-4 transition-all duration-500 relative h-full min-h-[400px]",
        isActive && [
          "shadow-lg shadow-primary/20 backdrop-blur",
          "bg-linear-to-br",
          layer.gradient,
          "animate-panel-pop",
        ],
        !isActive && isCompleted && "opacity-75",
        !isActive && !isCompleted && "opacity-50"
      )}
    >
      <div className="flex items-center justify-between mb-3">
        <div>
          <p className="text-[10px] uppercase tracking-[0.4em] text-muted-foreground">
            {stage.subtitle}
          </p>
          <p className="text-lg font-semibold">{layer.label}</p>
        </div>
        <span
          className={cn(
            "rounded-full px-3 py-1 text-xs font-semibold",
            isActive
              ? "bg-primary text-primary-foreground"
              : isCompleted
              ? "bg-emerald-100 text-emerald-700"
              : "bg-muted text-muted-foreground"
          )}
        >
          {isActive
            ? isReceiver
              ? "Decapsulate"
              : "Encapsulate"
            : isCompleted
            ? "Completed"
            : "Coming soon"}
        </span>
      </div>
      <p className="text-sm text-muted-foreground mb-4">{detailDescription}</p>

      {detailFields.length > 0 && (
        <div className="grid gap-3 animate-fade-in">
          {detailFields.map((field) => (
            <div
              key={field.label}
              className="rounded-2xl border border-white/30 bg-white/60 px-4 py-3 text-sm shadow-inner shadow-primary/10 backdrop-blur"
            >
              <p className="text-[10px] uppercase tracking-[0.4em] text-muted-foreground">
                {field.label}
              </p>
              <p className="text-base font-medium text-foreground">
                {field.value}
              </p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

type StageNarrativeProps = {
  stage: Stage;
  stageIndex: number;
  totalStages: number;
};

function StageNarrative({
  stage,
  stageIndex,
  totalStages,
}: StageNarrativeProps) {
  const sideLabel = stage.side === "sender" ? "Encapsulation" : "Decapsulation";

  return (
    <div className="rounded-3xl border border-border/60 bg-card/80 p-6 shadow-lg shadow-primary/5">
      <div className="mb-6 flex items-center gap-3">
        <div className="rounded-2xl bg-primary/10 p-3 text-primary"></div>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.4em] text-muted-foreground">
            Stage {stageIndex + 1} of {totalStages} • {sideLabel}
          </p>
          <h2 className="text-2xl font-semibold">{stage.title}</h2>
        </div>
      </div>
      <p className="text-base text-muted-foreground">{stage.summary}</p>
      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        <div className="rounded-2xl border border-primary/10 bg-primary/5 p-4 shadow-inner shadow-primary/5">
          <p className="text-xs uppercase tracking-[0.3em] text-primary/80">
            Active PDU
          </p>
          <p className="mt-1 text-base font-medium text-primary">
            {stage.pduLabel}
          </p>
        </div>
        <div className="rounded-2xl border border-dashed border-primary/20 bg-background/60 p-4">
          <p className="text-xs uppercase tracking-[0.3em] text-muted-foreground">
            Layer in focus
          </p>
          <p className="mt-1 text-base font-semibold text-foreground">
            {stage.subtitle}
          </p>
        </div>
      </div>
      <ul className="mt-6 grid gap-3 text-sm text-muted-foreground">
        {stage.bullets.map((bullet) => (
          <li
            key={bullet}
            className="rounded-2xl border border-dashed border-primary/20 bg-background/60 px-4 py-3"
          >
            {bullet}
          </li>
        ))}
      </ul>
    </div>
  );
}

type FlowTimelineProps = {
  stages: Stage[];
  currentIndex: number;
  isPlaying: boolean;
};

function FlowTimeline({ stages, currentIndex, isPlaying }: FlowTimelineProps) {
  return (
    <div className="rounded-3xl border border-border/60 bg-card/60 p-6 shadow-lg shadow-primary/5">
      <p className="text-xs font-semibold uppercase tracking-[0.4em] text-muted-foreground">
        Full journey roadmap
      </p>
      <div className="mt-4 flex flex-col gap-3">
        {stages.map((stage, index) => {
          const isLastStage = index === stages.length - 1;
          const isCurrentStage = index === currentIndex;
          const isCompleted =
            index < currentIndex ||
            (isLastStage && isCurrentStage && !isPlaying);

          const status = isCompleted
            ? "Completed"
            : isCurrentStage
            ? "In progress"
            : "Pending";
          const statusColor = isCompleted
            ? "bg-emerald-100 text-emerald-700"
            : isCurrentStage
            ? "bg-amber-100 text-amber-700"
            : "bg-muted text-muted-foreground";

          return (
            <div
              key={stage.id}
              className="rounded-2xl border border-dashed border-border/80 bg-linear-to-br from-background/40 to-muted/60 px-4 py-3"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-xs font-semibold uppercase tracking-[0.3em] text-muted-foreground">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <div>
                    <p className="text-base font-semibold">{stage.title}</p>
                    <p className="text-sm text-muted-foreground">
                      {stage.subtitle}
                    </p>
                  </div>
                </div>
                <span
                  className={cn(
                    "rounded-full px-3 py-1 text-xs font-semibold",
                    statusColor
                  )}
                >
                  {status}
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

type ManualControlPanelProps = {
  currentStage: number;
  totalStages: number;
  onStageSelect: (index: number) => void;
  onPrev: () => void;
  onNext: () => void;
};

function ManualControlPanel({
  currentStage,
  totalStages,
  onStageSelect,
  onPrev,
  onNext,
}: ManualControlPanelProps) {
  return (
    <div className="fixed left-1/2 bottom-[72px] z-50 -translate-x-1/2 translate-y-1/2">
      <div className="rounded-2xl border border-border/80 bg-card/95 backdrop-blur-lg p-4 shadow-2xl shadow-primary/20">
        <div className="mb-3 flex gap-2">
          {Array.from({ length: totalStages }).map((_, index) => (
            <button
              key={index}
              onClick={() => onStageSelect(index)}
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-lg text-sm font-semibold transition-all",
                "border-2",
                index === currentStage
                  ? "border-primary bg-primary text-primary-foreground shadow-lg shadow-primary/30"
                  : "border-border/60 bg-background text-foreground hover:border-primary/50 hover:bg-accent"
              )}
              aria-label={`Go to stage ${index + 1}`}
            >
              {index + 1}
            </button>
          ))}
        </div>

        <div className="flex gap-2">
          <Button
            onClick={onPrev}
            variant="outline"
            size="lg"
            className="flex-1 gap-2"
            disabled={currentStage === 0}
          >
            <ChevronLeft className="h-4 w-4" />
            Prev
          </Button>
          <Button
            onClick={onNext}
            variant="outline"
            size="lg"
            className="flex-1 gap-2"
            disabled={currentStage === totalStages - 1}
          >
            Next
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
      </div>
    </div>
  );
}
