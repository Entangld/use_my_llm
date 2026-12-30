"use client";
import {useEffect, useId, useRef, useState} from "react";
import {FiChevronDown} from "react-icons/fi";
import {compareModelPrices} from "../../lib/model-pricing";
const labels:Record<string,string>={openai:"OpenAI",anthropic:"Anthropic",gemini:"Gemini"};

export default function FileModelDropdown({
  file,
  options,
  value,
  disabled,
  onChange,
  emptyLabel = "Use endpoint execution model",
}: {
  file: { filename: string; model_estimates: {provider:string; model:string; estimatedCost:number|null}[]; file_model: {provider:string; model:string}|null };
  options: {provider:string; model:string; inputPrice:number; outputPrice:number}[];
  value: string;
  disabled: boolean;
  onChange: (value: string) => void;
  emptyLabel?: string;
}) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const id = useId();
  const entries = options
    .map((model) => ({
      model,
      value: JSON.stringify([model.provider, model.model]),
      cost:
        file.model_estimates.find(
          (item) =>
            item.provider === model.provider && item.model === model.model,
        )?.estimatedCost ?? null,
    }))
    .sort((a, b) =>
      a.cost === null
        ? b.cost === null
          ? compareModelPrices(a.model, b.model)
          : 1
        : b.cost === null
          ? -1
          : a.cost - b.cost || compareModelPrices(a.model, b.model),
    );
  const knownCosts = entries.flatMap((entry) =>
    entry.cost === null ? [] : [entry.cost],
  );
  const minCost = Math.min(...knownCosts),
    maxCost = Math.max(...knownCosts);
  const costBadge = (cost: number | null) => {
    const description =
      cost === null
        ? "Full-file input cost unavailable"
        : `Estimated full-file input cost: $${cost.toFixed(8)}`;
    const fraction =
      cost === null || minCost === maxCost
        ? 0
        : (cost - minCost) / (maxCost - minCost);
    const color =
      cost === null
        ? "#a3a3a3"
        : `hsl(${Math.round(120 * (1 - fraction))} 70% 60%)`;
    return (
      <span
        className="model-price-badge"
        style={{ backgroundColor: color }}
        aria-label={description}
        title={description}
      >
        $
      </span>
    );
  };
  const current = entries.find((entry) => entry.value === value);
  const selectedIndex = Math.max(
    0,
    entries.findIndex((entry) => entry.value === value) + 1,
  );
  useEffect(() => {
    if (!open) return;
    function close(event: PointerEvent) {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);
  useEffect(() => {
    if (open)
      document
        .getElementById(`${id}-option-${active}`)
        ?.scrollIntoView({ block: "nearest" });
  }, [open, active, id]);
  function choose(index: number) {
    const selected = index === 0 ? "" : entries[index - 1]?.value;
    if (selected === undefined) return;
    onChange(selected);
    setOpen(false);
    button.current?.focus();
  }
  function keys(event: React.KeyboardEvent<HTMLButtonElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!open) {
        setActive(selectedIndex);
        setOpen(true);
      } else
        setActive((index) =>
          Math.max(
            0,
            Math.min(
              entries.length,
              index + (event.key === "ArrowDown" ? 1 : -1),
            ),
          ),
        );
    } else if (open && (event.key === "Home" || event.key === "End")) {
      event.preventDefault();
      setActive(event.key === "Home" ? 0 : entries.length);
    } else if (open && (event.key === "Enter" || event.key === " ")) {
      event.preventDefault();
      choose(active);
    } else if (event.key === "Escape" || event.key === "Tab") setOpen(false);
  }
  const costText = (cost: number | null) =>
    cost === null
      ? "Full-file estimate unavailable"
      : `Full-file input: $${cost.toFixed(8)}`;
  return (
    <div className="model-select mt-2" ref={root}>
      <button
        ref={button}
        type="button"
        className="model-select-trigger"
        disabled={disabled}
        role="combobox"
        aria-label={`Model for ${file.filename}`}
        aria-expanded={open}
        aria-controls={`${id}-list`}
        aria-activedescendant={open ? `${id}-option-${active}` : undefined}
        aria-haspopup="listbox"
        onKeyDown={keys}
        onClick={() => {
          if (!open) setActive(selectedIndex);
          setOpen(!open);
        }}
      >
        <span className="model-select-value">
          {current ? (
            <>
              <span>
                {(labels[current.model.provider] ?? current.model.provider)} · {current.model.model} —{" "}
                {costText(current.cost)}
              </span>
              {costBadge(current.cost)}
            </>
          ) : value ? (
            `${JSON.parse(value).join(" · ")} (unavailable)`
          ) : (
            emptyLabel
          )}
        </span>
        <FiChevronDown aria-hidden="true" />
      </button>
      {open && (
        <div
          id={`${id}-list`}
          className="model-select-options"
          role="listbox"
          aria-label={`Models for ${file.filename}`}
        >
          <div
            id={`${id}-option-0`}
            role="option"
            aria-selected={!value}
            className={`model-select-option${active === 0 ? " is-active" : ""}`}
            onMouseMove={() => setActive(0)}
            onClick={() => choose(0)}
          >
            {emptyLabel}
          </div>
          {entries.map((entry, index) => (
            <div
              key={entry.value}
              id={`${id}-option-${index + 1}`}
              role="option"
              aria-selected={entry.value === value}
              className={`model-select-option${active === index + 1 ? " is-active" : ""}`}
              onMouseMove={() => setActive(index + 1)}
              onClick={() => choose(index + 1)}
            >
              <span>
                {(labels[entry.model.provider] ?? entry.model.provider)} · {entry.model.model}
                <br />
                <small className="console-muted">{costText(entry.cost)}</small>
              </span>
              {costBadge(entry.cost)}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

