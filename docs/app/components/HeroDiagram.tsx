"use client";

import { useState } from "react";
import { FiBox, FiShield } from "react-icons/fi";
import { RiAiGenerate3dLine, RiAiGenerate2Line } from "react-icons/ri";

const steps = [
  {
    id: "application",
    label: "AI App",
    caption: "It needs to make calls to LLMs",
    Icon: RiAiGenerate3dLine,
    title: "AI costs can put free apps out of reach",
    description:
      "When developers pay for every AI request, costs grow with usage, making free apps hard to sustain. Users may also have little say in which model providers receive their data.",
  },
  {
    id: "usemyllm",
    label: "UseMyLLM",
    caption: "User hosted gateway",
    Icon: FiShield,
    title: "Offer your app for free. Let users bring the AI.",
    description:
      "Users connect your app to their own AI endpoint, so you can offer the core application for free without funding their model usage. They choose where their data goes, set usage terms, review activity, and revoke access.",
  },
  {
    id: "model",
    label: "BYOM: Bring Your Own Model",
    caption: "Cloud, Self-hosted, Local",
    Icon: RiAiGenerate2Line,
    title: "Users bring their own model",
    description:
      "Users can connect to popular LLM providers like ChatGPT, Claude, Gemini or use a self-hosted Local Model running on their own hardware. By default Use My LLM allows users to connect to an Ollama service",
  },
];

export default function HeroDiagram() {
  const [selected, setSelected] = useState(0);
  const active = steps[selected];

  return (
    <div className="diagram">
      <p className="diagram-hint">Select a step to explore how it works.</p>
      <div className="diagram-flow">
        {steps.map(({ id, label, caption, Icon }, index) => (
          <div className="diagram-step" key={id}>
            {index > 0 && <div className="diagram-link" aria-hidden="true" />}
            <button
              type="button"
              id={`diagram-${id}`}
              className={`diagram-node${id === "usemyllm" ? " diagram-node-brand" : ""}`}
              aria-pressed={selected === index}
              aria-controls="diagram-explanation"
              onClick={() => setSelected(index)}
            >
              <span className="diagram-icon">
                <Icon aria-hidden="true" />
              </span>
              <strong>{label}</strong>
              <small>{caption}</small>
            </button>
          </div>
        ))}
      </div>
      <div
        className="diagram-explanation"
        id="diagram-explanation"
        role="region"
        aria-labelledby={`diagram-${active.id}`}
        aria-live="polite"
      >
        {steps.map((step, index) => (
          <div
            className="diagram-explanation-item"
            key={step.id}
            aria-hidden={selected !== index ? true : undefined}
          >
            <h2>{step.title}</h2>
            <p>{step.description}</p>
          </div>
        ))}
      </div>
    </div>
  );
}
