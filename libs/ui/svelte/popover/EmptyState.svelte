<script lang="ts">
  import Icon from "libs/ui/svelte/components/Icon/Icon.svelte";
  import type { IconName } from "libs/ui/icons";

  interface Props {
    icon?: IconName | string;
    title: string;
    description?: string;
  }

  let { icon = "TbInbox", title, description }: Props = $props();
</script>

<div class="aevora-empty">
  <Icon iconName={icon as IconName} />
  <strong>{title}</strong>
  {#if description}
    <p>{description}</p>
  {/if}
</div>
