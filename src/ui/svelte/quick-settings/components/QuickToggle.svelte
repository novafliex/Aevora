<script lang="ts">
  import { Icon } from "libs/ui/svelte/components/Icon";
  import type { IconName } from "libs/ui/icons";

  interface Props {
    icon: IconName | string;
    label: string;
    active?: boolean;
    disabled?: boolean;
    title?: string;
    onclick: () => void;
  }

  let { icon, label, active = false, disabled = false, title, onclick }: Props = $props();
</script>

<button
  type="button"
  class="aevora-tile qs-toggle-tile"
  data-active={active}
  {disabled}
  title={title || label}
  aria-pressed={active}
  onclick={onclick}
>
  <Icon iconName={icon as IconName} />
  <span>{label}</span>
</button>
