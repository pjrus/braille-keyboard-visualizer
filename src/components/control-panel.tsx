"use client";

import type {
  Binding,
  BindingResult,
  CameraView,
  Geometry,
  GeometryKey,
  Mode,
  OverlayKey,
  Settings,
  Side,
  SideAction,
} from "@/lib/types";
import { useState } from "react";
import type { FocusEventHandler, KeyboardEvent, KeyboardEventHandler, ReactNode } from "react";
import { createDotToKeyMap, formatKeyLabel, SIDE_ACTION_LABELS, SIDE_ACTIONS } from "../lib/config";

const MODE_OPTIONS: readonly { value: Mode; label: string }[] = Object.freeze([
  { value: "triangular", label: "Triangular" },
  { value: "integrated", label: "Integrated" },
  { value: "arc", label: "Arc" },
  { value: "hable", label: "Hable" },
  { value: "chameleon", label: "Chameleon" },
]);

const CAMERA_OPTIONS: readonly { value: CameraView; label: string }[] = Object.freeze([
  { value: "ergonomic", label: "Ergonomic" },
  { value: "top", label: "Top" },
  { value: "side", label: "Side" },
]);

const DOT_ROWS = Object.freeze([
  {
    dots: [1, 2, 3],
    description: "Dots 1 · 2 · 3",
  },
  {
    dots: [4, 5, 6],
    description: "Dots 4 · 5 · 6",
  },
]);

const KEY_BINDINGS: readonly (Binding & { label: string })[] = Object.freeze([
  { type: "dot", id: 1, label: "Dot 1" },
  { type: "dot", id: 2, label: "Dot 2" },
  { type: "dot", id: 3, label: "Dot 3" },
  { type: "dot", id: 4, label: "Dot 4" },
  { type: "dot", id: 5, label: "Dot 5" },
  { type: "dot", id: 6, label: "Dot 6" },
  { type: "side", id: "left", label: "Left side" },
  { type: "side", id: "right", label: "Right side" },
]);

const DEFAULT_KEYMAP_HINT = "Select a field, then press a printable key to remap that control.";

export function ControlPanel({
  settings,
  geometry,
  cameraView,
  isSceneReady,
  onModeChange,
  onGeometryChange,
  onOverlayChange,
  onRepeatKeyboardActionsChange,
  onSideActionChange,
  onKeyBinding,
  onResetKeymap,
  onCameraView,
  onSnapshot,
}: {
  settings: Settings;
  geometry: Geometry;
  cameraView: CameraView | null;
  isSceneReady: boolean;
  onModeChange: (mode: Mode) => void;
  onGeometryChange: (key: GeometryKey, value: number) => void;
  onOverlayChange: (key: OverlayKey, value: boolean) => void;
  onRepeatKeyboardActionsChange: (value: boolean) => void;
  onSideActionChange: (side: Side, action: SideAction) => void;
  onKeyBinding: (binding: Binding, key: string) => BindingResult;
  onResetKeymap: () => void;
  onCameraView: (view: CameraView) => void;
  onSnapshot: () => void;
}) {
  // Only remapping feedback is local; settings updates stay with the parent state owner.
  const [keymapStatus, setKeymapStatus] = useState(DEFAULT_KEYMAP_HINT);
  const [hasKeymapError, setHasKeymapError] = useState(false);
  // Settings are stored key-to-dot, while this panel displays one shortcut per dot.
  const dotToKey = createDotToKeyMap(settings.keyToDot);

  function setStatus(message: string, isError: boolean) {
    setKeymapStatus(message);
    setHasKeymapError(Boolean(isError));
  }

  function handleKeyBinding(binding: Binding, event: KeyboardEvent<HTMLInputElement>) {
    // Preserve normal keyboard navigation through the remapping fields.
    if (event.key === "Tab") {
      return;
    }

    event.preventDefault();

    // Escape leaves the capture field without changing the current binding.
    if (event.key === "Escape") {
      setStatus(DEFAULT_KEYMAP_HINT, false);
      event.currentTarget.blur();
      return;
    }

    if (event.ctrlKey || event.metaKey || event.altKey) {
      setStatus("Use a single key on its own, without modifier shortcuts.", true);
      return;
    }

    // Shift is meaningful for letters, whose normalised binding is case-insensitive; shifted symbols are rejected.
    if (event.shiftKey && !isLetterKey(event.key)) {
      setStatus("Use an unshifted printable key, or a letter key.", true);
      return;
    }

    const result = onKeyBinding(binding, event.key);
    if (result.error) {
      setStatus(result.error, true);
      return;
    }

    setStatus(result.message ?? DEFAULT_KEYMAP_HINT, false);
    event.currentTarget.blur();
  }

  function handleResetKeymap() {
    onResetKeymap();
    setStatus("Keyboard mappings reset to the default layout.", false);
  }

  return (
    <aside className="control-panel" aria-label="Keyboard controls">
      <header className="control-panel__header">
        <p className="eyebrow">Braille keyboard visualiser</p>
        <h1>Explore the layout</h1>
        <p>Adjust the model, test chords and find a comfortable keyboard arrangement.</p>
      </header>

      <PanelSection title="Layout mode">
        <div className="segmented-control segmented-control--modes" aria-label="Layout mode">
          {MODE_OPTIONS.map(function renderMode(option) {
            return (
              <button
                className={"segmented-control__button" + (settings.mode === option.value ? " is-active" : "")}
                type="button"
                aria-pressed={settings.mode === option.value}
                key={option.value}
                onClick={function selectMode() {
                  onModeChange(option.value);
                }}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <p className="control-panel__hint">
          Triangular uses a rear tilt. Integrated is flat. Arc fans the keys outward. Hable uses diagonal finger keys
          with front thumb pads. Chameleon keeps a shallow finger row and leaves room for a separate tactile display.
        </p>
      </PanelSection>

      <PanelSection title="Geometry">
        <RangeControl
          label="Key indent"
          value={geometry.indent}
          min={-1}
          max={1}
          step={0.01}
          displayValue={formatSignedNumber(geometry.indent)}
          onChange={function changeIndent(value) {
            onGeometryChange("indent", value);
          }}
        />
        <p className="control-panel__hint">− recessed dimples · 0 flush · + raised domes</p>
        <RangeControl
          label="Incline angle"
          value={geometry.angleDeg}
          min={0}
          max={35}
          step={0.5}
          displayValue={geometry.angleDeg + "°"}
          disabled={settings.mode !== "triangular"}
          onChange={function changeAngle(value) {
            onGeometryChange("angleDeg", value);
          }}
        />
        {settings.mode !== "triangular" && (
          <p className="control-panel__hint">Incline applies only to Triangular mode. This layout stays flat.</p>
        )}
        <RangeControl
          label="Key diameter"
          value={geometry.keyDia}
          min={0.4}
          max={0.62}
          step={0.01}
          displayValue={geometry.keyDia.toFixed(2)}
          onChange={function changeDiameter(value) {
            onGeometryChange("keyDia", value);
          }}
        />
      </PanelSection>

      <PanelSection title="Overlays">
        <CheckboxControl
          label="Side action buttons"
          checked={settings.showSides}
          onChange={function toggleSides(value) {
            onOverlayChange("showSides", value);
          }}
        />
        <CheckboxControl
          label="Dot numbers (1–6)"
          checked={settings.showNumbers}
          onChange={function toggleNumbers(value) {
            onOverlayChange("showNumbers", value);
          }}
        />
        <CheckboxControl
          label="Letter mapping (A preview)"
          checked={settings.showLetters}
          onChange={function toggleLetters(value) {
            onOverlayChange("showLetters", value);
          }}
        />
      </PanelSection>

      <PanelSection title="Keyboard typing">
        <p className="control-panel__hint">
          Hold keys together, then release them all to commit a letter. Click dots to toggle them.
        </p>
        <CheckboxControl
          label="Repeat held actions"
          checked={settings.repeatKeyboardActions}
          onChange={onRepeatKeyboardActionsChange}
        />
        <p className="control-panel__hint">
          When enabled, holding a side action key, Space or Backspace repeats its action. Dot keys still form one chord.
        </p>
        <div className="keymap-summary">
          {DOT_ROWS.map(function renderDotRow(row) {
            return (
              <div className="keymap-summary__row" key={row.description}>
                {row.dots.map(function renderToken(dot) {
                  return <kbd key={dot}>{formatKeyLabel(dotToKey[dot])}</kbd>;
                })}
                <span>{row.description}</span>
              </div>
            );
          })}
          <div className="keymap-summary__row">
            <kbd>{formatKeyLabel(settings.sideKeys.left)}</kbd>
            <kbd>{formatKeyLabel(settings.sideKeys.right)}</kbd>
            <span>
              Side {SIDE_ACTION_LABELS[settings.sideActions.left].toLowerCase()} ·{" "}
              {SIDE_ACTION_LABELS[settings.sideActions.right].toLowerCase()}
            </span>
          </div>
          <div className="keymap-summary__row">
            <kbd>Space</kbd>
            <span>Commit current chord</span>
          </div>
          <div className="keymap-summary__row">
            <kbd>Esc</kbd>
            <span>Clear chord</span>
          </div>
        </div>

        <div className="action-controls" aria-label="Physical button actions">
          <ActionSelect
            label="Left button action"
            side="left"
            value={settings.sideActions.left}
            onChange={onSideActionChange}
          />
          <ActionSelect
            label="Right button action"
            side="right"
            value={settings.sideActions.right}
            onChange={onSideActionChange}
          />
        </div>

        <div className="keymap-fields">
          {KEY_BINDINGS.map(function renderKeyBinding(binding) {
            const key = binding.type === "dot"
              ? dotToKey[binding.id]
              : settings.sideKeys[binding.id];

            return (
              <KeymapField
                binding={binding}
                key={binding.type + "-" + binding.id}
                value={formatKeyLabel(key)}
                sublabel={binding.type === "side"
                  ? "(" + SIDE_ACTION_LABELS[settings.sideActions[binding.id]] + ")"
                  : undefined}
                onFocus={function focusKeymapField() {
                  setStatus("Press a printable key for " + binding.label.toLowerCase() + ".", false);
                }}
                onKeyDown={function updateKeymapBinding(event) {
                  handleKeyBinding(binding, event);
                }}
              />
            );
          })}
        </div>
        <p
          className={"control-panel__hint keymap-status" + (hasKeymapError ? " is-error" : "")}
          aria-live="polite"
        >
          {keymapStatus}
        </p>
        <button className="secondary-button" type="button" onClick={handleResetKeymap}>
          Reset keyboard mappings
        </button>
      </PanelSection>

      <PanelSection title="Camera">
        <div className="segmented-control" aria-label="Camera view">
          {CAMERA_OPTIONS.map(function renderCamera(option) {
            return (
              <button
                className={"segmented-control__button" + (cameraView === option.value ? " is-active" : "")}
                type="button"
                aria-pressed={cameraView === option.value}
                key={option.value}
                onClick={function selectCamera() {
                  onCameraView(option.value);
                }}
              >
                {option.label}
              </button>
            );
          })}
        </div>
        <button
          className="primary-button"
          type="button"
          disabled={!isSceneReady}
          onClick={onSnapshot}
        >
          Save screenshot
        </button>
      </PanelSection>

      <footer className="control-panel__footer">
        Drag the model to orbit · scroll to zoom · right-drag to pan
      </footer>
    </aside>
  );
}

function PanelSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="panel-section">
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function RangeControl(
  { label, value, min, max, step, displayValue, disabled, onChange }: {
    label: string;
    value: number;
    min: number;
    max: number;
    step: number;
    displayValue: string;
    disabled?: boolean;
    onChange: (value: number) => void;
  },
) {
  return (
    <label className="range-control">
      <span>{label}</span>
      <output>{displayValue}</output>
      <input
        type="range"
        value={value}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        onChange={function updateRange(event) {
          onChange(Number.parseFloat(event.target.value));
        }}
      />
    </label>
  );
}

function CheckboxControl(
  { label, checked, onChange }: { label: string; checked: boolean; onChange: (value: boolean) => void },
) {
  return (
    <label className="checkbox-control">
      <input
        type="checkbox"
        checked={checked}
        onChange={function updateCheckbox(event) {
          onChange(event.target.checked);
        }}
      />
      <span>{label}</span>
    </label>
  );
}

function KeymapField(
  { binding, value, sublabel, onFocus, onKeyDown }: {
    binding: Binding & { label: string };
    value: string;
    sublabel?: string;
    onFocus: FocusEventHandler<HTMLInputElement>;
    onKeyDown: KeyboardEventHandler<HTMLInputElement>;
  },
) {
  const id = "keymap-" + binding.type + "-" + binding.id;

  return (
    <label className="keymap-field" htmlFor={id}>
      <span>
        {binding.label}
        {sublabel ? <span className="keymap-field__sublabel">{sublabel}</span> : null}
      </span>
      {/* The read-only field is a focus target for keyboard capture, not an editable text input. */}
      <input
        id={id}
        value={value}
        readOnly
        aria-label={"Keyboard shortcut for " + binding.label}
        onFocus={onFocus}
        onClick={function selectValue(event) {
          event.currentTarget.select();
        }}
        onKeyDown={onKeyDown}
      />
    </label>
  );
}

function ActionSelect({
  label,
  side,
  value,
  onChange,
}: {
  label: string;
  side: Side;
  value: SideAction;
  onChange: (side: Side, action: SideAction) => void;
}) {
  const id = "action-" + side;

  return (
    <label className="action-control" htmlFor={id}>
      <span>{label}</span>
      <select
        id={id}
        value={value}
        aria-label={label}
        onChange={function updateAction(event) {
          onChange(side, event.target.value as SideAction);
        }}
      >
        {SIDE_ACTIONS.map(function renderOption(action) {
          return (
            <option key={action} value={action}>
              {SIDE_ACTION_LABELS[action]}
            </option>
          );
        })}
      </select>
    </label>
  );
}

function formatSignedNumber(value: number) {
  return (value >= 0 ? "+" : "") + value.toFixed(2);
}

function isLetterKey(key: string) {
  return typeof key === "string" && key.toLowerCase() !== key.toUpperCase();
}
