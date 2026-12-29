<script lang="ts">
  import Icon from "libs/ui/svelte/components/Icon/Icon.svelte";
  import type { IconName } from "libs/ui/icons";

  interface Props {
    value: number;
    label: string;
    icon: IconName | string;
    onInput: (value: number) => void;
    onCommit?: () => void;
    muted?: boolean;
    mutedIcon?: IconName | string;
    muteLabel?: string;
    onMute?: () => void;
    disabled?: boolean;
    showValue?: boolean;
  }

  let {
    value,
    label,
    icon,
    onInput,
    onCommit,
    muted = false,
    mutedIcon,
    muteLabel,
    onMute,
    disabled = false,
    showValue = true,
  }: Props = $props();

  const clamped = $derived(Math.max(0, Math.min(100, Math.round(Number(value) || 0))));
  const shownIcon = $derived((muted && mutedIcon ? mutedIcon : icon) as IconName);
</script>

<div class="aevora-slider-row" aria-disabled={disabled}>
  {#if onMute}
    <button
      type="button"
      class="aevora-slider-leading"
      aria-label={muteLabel || label}
      title={muteLabel || label}
      {disabled}
      onclick={onMute}
    >
      <Icon iconName={shownIcon} />
    </button>
  {:else}
    <span class="aevora-slider-leading" aria-hidden="true">
      <Icon iconName={shownIcon} />
    </span>
  {/if}
  <input
    class="aevora-range"
    type="range"
    min={0}
    max={100}
    step={1}
    value={clamped}
    style:--aevora-progress={`${clamped}%`}
    aria-label={label}
    {disabled}
    oninput={(event) => onInput(Number(event.currentTarget.value))}
    onchange={() => onCommit?.()}
  />
  {#if showValue}
    <span class="aevora-slider-value">{clamped}%</span>
  {:else}
    <span></span>
  {/if}
</div>
