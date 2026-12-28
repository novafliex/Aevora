<script lang="ts">
  import { convertFileSrc } from "@tauri-apps/api/core";
  import { invoke, SeelenCommand, Widget } from "@seelen-ui/lib";
  import { t } from "./i18n";
  import { editorState, resetState } from "./state.svelte";
  import CanvasRenderer from "./CanvasRenderer.svelte";
  import { onDestroy } from "svelte";
  import { LatestImageRequest } from "./imageRequest.ts";

  const CANVAS_SIZE = 512;

  let bgCanvas = $state<HTMLCanvasElement>();
  let imageCanvas = $state<HTMLCanvasElement>();
  let drawCanvas = $state<HTMLCanvasElement>();
  let fileInput: HTMLInputElement;
  let errorMessage = $state("");
  let imageLoading = $state(false);
  // Independent of resetState(): a trigger for another entry must not unlock
  // an older pending save or allow its completion to hide the newer editor.
  let submitting = $state(false);
  const imageRequests = new LatestImageRequest();
  onDestroy(() => imageRequests.cancel());

  $effect(() => {
    Widget.self.ready();
  });

  function failImageLoad(generation: number, error: unknown) {
    if (!imageRequests.finish(generation)) return;
    imageLoading = false;
    errorMessage = String(error);
  }

  function loadImageBlob(blob: Blob, generation: number, reset: boolean) {
    if (!imageRequests.isCurrent(generation)) return;
    const url = URL.createObjectURL(blob);
    const img = new Image();
    imageRequests.addCleanup(generation, () => {
      img.onload = null;
      img.onerror = null;
      URL.revokeObjectURL(url);
    });
    img.onload = () => {
      if (!imageRequests.finish(generation)) return;
      imageLoading = false;
      if (reset) resetState();
      editorState.overlayImage = img;
    };
    img.onerror = () => failImageLoad(generation, "Cannot decode the selected image.");
    img.src = url;
  }

  function loadExistingIcon(path: string, generation: number, reset: boolean) {
    imageLoading = true;
    const controller = new AbortController();
    imageRequests.addCleanup(generation, () => controller.abort());
    fetch(convertFileSrc(path), { signal: controller.signal })
      .then((response) => {
        if (!response.ok) throw new Error(`Cannot load icon (${response.status}).`);
        return response.blob();
      })
      .then((blob) => loadImageBlob(blob, generation, reset))
      .catch((error) => {
        if (!controller.signal.aborted) failImageLoad(generation, error);
      });
  }

  function loadSelectedFile(file: File) {
    if (submitting) return;
    const generation = imageRequests.begin();
    errorMessage = "";
    imageLoading = true;
    loadImageBlob(file, generation, true);
  }

  function clearDraw() {
    if (!drawCanvas) return;
    drawCanvas.getContext("2d")!.clearRect(0, 0, CANVAS_SIZE, CANVAS_SIZE);
  }

  $effect(() => {
    editorState.entry;
    clearDraw();
  });

  function handleReset() {
    if (submitting) return;
    const generation = imageRequests.begin();
    imageLoading = false;
    errorMessage = "";
    resetState();
    clearDraw();
    const icon = editorState.entry?.icon;
    const path = icon?.base ?? icon?.light ?? icon?.dark;
    if (path) loadExistingIcon(path, generation, false);
  }

  $effect(() => {
    const icon = editorState.entry?.icon;
    const path = icon?.base ?? icon?.light ?? icon?.dark;
    const generation = imageRequests.begin();
    imageLoading = false;
    errorMessage = "";
    // Fetch as blob to avoid tainting the canvas with the asset:// cross-origin URL.
    if (path) loadExistingIcon(path, generation, false);
    return () => imageRequests.cancel();
  });

  function onFileChange(e: Event) {
    const input = e.target as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (file) loadSelectedFile(file);
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    const file = e.dataTransfer?.files?.[0];
    if (!file || !file.type.startsWith("image/")) return;
    loadSelectedFile(file);
  }

  async function deleteCustomIcon() {
    const entry = editorState.entry;
    if (!entry || submitting) return;
    submitting = true;
    errorMessage = "";
    try {
      await invoke(SeelenCommand.DeleteUserCustomAppIcon, { entry });
      if (editorState.entry === entry) Widget.getCurrent().hide();
    } catch (error) {
      if (editorState.entry === entry) errorMessage = String(error);
    } finally {
      submitting = false;
    }
  }

  async function save() {
    const entry = editorState.entry;
    if (!bgCanvas || !imageCanvas || !drawCanvas || !entry || submitting || imageLoading) {
      return;
    }
    submitting = true;
    errorMessage = "";
    try {
      const temp = document.createElement("canvas");
      temp.width = CANVAS_SIZE;
      temp.height = CANVAS_SIZE;
      const ctx = temp.getContext("2d")!;
      ctx.drawImage(bgCanvas, 0, 0);
      ctx.drawImage(imageCanvas, 0, 0);
      ctx.drawImage(drawCanvas, 0, 0);

      const dataUrl = temp.toDataURL("image/png");
      const iconBase64 = dataUrl.split(",")[1]!;

      await invoke(SeelenCommand.RegisterUserCustomAppIcon, {
        iconBase64,
        entry,
      });

      if (editorState.entry === entry) Widget.getCurrent().hide();
    } catch (error) {
      if (editorState.entry === entry) errorMessage = String(error);
    } finally {
      submitting = false;
    }
  }
</script>

<div class="icon-editor">
  <div class="editor-main">
    <div class="canvas-column">
      <CanvasRenderer bind:bgCanvas bind:imageCanvas bind:drawCanvas ondrop={onDrop} />

      <div class="draw-toolbar">
        <button
          data-skin="default"
          class:draw-active={editorState.drawMode}
          onclick={() => (editorState.drawMode = !editorState.drawMode)}
        >
          {editorState.drawMode ? $t("draw_mode_on") : $t("draw_mode_off")}
        </button>

        {#if editorState.drawMode}
          <input
            data-skin="default"
            type="color"
            bind:value={editorState.drawColor}
            title={$t("draw_color")}
          />

          <label class="brush-label">
            <span class="section-label">{$t("brush_size")}: {editorState.brushSize}px</span>
            <input
              data-skin="flat"
              type="range"
              min="1"
              max="50"
              bind:value={editorState.brushSize}
            />
          </label>

          <button data-skin="default" onclick={clearDraw}>
            {$t("clear_draw")}
          </button>
        {/if}
      </div>
    </div>

    <div class="controls">
      <section class="control-section">
        <button data-skin="default" onclick={() => fileInput.click()}>
          {$t("pick_image")}
        </button>
        <input
          bind:this={fileInput}
          type="file"
          accept="image/*"
          style="display: none"
          onchange={onFileChange}
        />
      </section>

      {#if editorState.overlayImage}
        <section class="control-section">
          <label for="range-x" class="section-label">{$t("position_x")}: {Math.round(editorState.overlayX)}</label>
          <input
            id="range-x"
            data-skin="flat"
            type="range"
            min={-CANVAS_SIZE}
            max={CANVAS_SIZE}
            bind:value={editorState.overlayX}
          />

          <label for="range-y" class="section-label">{$t("position_y")}: {Math.round(editorState.overlayY)}</label>
          <input
            id="range-y"
            data-skin="flat"
            type="range"
            min={-CANVAS_SIZE}
            max={CANVAS_SIZE}
            bind:value={editorState.overlayY}
          />

          <label for="range-scale" class="section-label">{$t("scale")}: {editorState.overlayScale.toFixed(2)}</label>
          <input
            id="range-scale"
            data-skin="flat"
            type="range"
            min="0.1"
            max="4"
            step="0.01"
            bind:value={editorState.overlayScale}
          />
        </section>
      {/if}

      <section class="control-section">
        <span class="section-label">{$t("background")}</span>
        <div class="radio-group">
          <label>
            <input data-skin="default" type="radio" bind:group={editorState.bgType} value="none" />
            {$t("none")}
          </label>
          <label>
            <input data-skin="default" type="radio" bind:group={editorState.bgType} value="solid" />
            {$t("solid")}
          </label>
          <label>
            <input
              data-skin="default"
              type="radio"
              bind:group={editorState.bgType}
              value="gradient"
            />
            {$t("gradient")}
          </label>
        </div>
        {#if editorState.bgType === "solid"}
          <input data-skin="default" type="color" bind:value={editorState.bgColor} />
        {:else if editorState.bgType === "gradient"}
          <div class="gradient-controls">
            <input data-skin="default" type="color" bind:value={editorState.bgGradientStart} />
            <input data-skin="default" type="color" bind:value={editorState.bgGradientEnd} />

            <label>
              <span class="section-label">{$t("angle")}: {editorState.bgGradientAngle}°</span>
              <input
                data-skin="flat"
                type="range"
                min="0"
                max="360"
                bind:value={editorState.bgGradientAngle}
              />
            </label>
          </div>
        {/if}
      </section>

      <section class="control-section">
        <label class="checkbox-label">
          <input
            data-skin="default"
            type="checkbox"
            bind:checked={editorState.isApproximatelySquare}
          />
          {$t("approximately_square")}
        </label>
      </section>
    </div>
  </div>

  {#if errorMessage}
    <div class="editor-error" role="alert">{errorMessage}</div>
  {/if}
  <div class="action-buttons">
    <button
      data-skin="default"
      onclick={deleteCustomIcon}
      disabled={!editorState.entry || submitting}
    >
      {$t("delete")}
    </button>
    <button data-skin="default" onclick={handleReset} disabled={submitting}>{$t("reset")}</button>
    <button data-skin="solid" onclick={save} disabled={!editorState.entry || submitting || imageLoading}>
      {submitting ? $t("saving") : $t("save")}
    </button>
  </div>
</div>

<style>
  :global(body) {
    overflow: hidden;
    background: var(--slu-std-bg-color);
  }

  .icon-editor {
    width: 100vw;
    height: 100vh;

    display: flex;
    flex-direction: column;
    justify-content: space-between;
    gap: var(--spacing-m);
    padding: var(--spacing-m);

    overflow: hidden;
  }

  .editor-main {
    display: flex;
    flex-wrap: wrap;
    gap: var(--spacing-m);
    flex: 1;
    min-height: 0;
    align-items: flex-start;
    overflow: auto;
  }

  .canvas-column {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-s);
    flex-shrink: 0;
  }

  .draw-toolbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: var(--spacing-s);
    width: 256px;
  }

  .brush-label {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-2xs);
    flex: 1;
    min-width: 100px;
  }

  .draw-active {
    outline: 2px solid var(--system-accent-color);
  }

  .controls {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-s);
    flex: 1;
    min-width: 200px;
    min-height: 0;
    align-self: stretch;
    overflow: auto;
  }

  .control-section {
    display: flex;
    flex-direction: column;
    gap: var(--spacing-xs);
  }

  .section-label {
    font-size: 0.75rem;
    opacity: 0.7;
  }

  .radio-group {
    display: flex;
    flex-wrap: wrap;
    gap: var(--spacing-m);
    font-size: 0.85rem;
  }

  .checkbox-label {
    display: flex;
    align-items: center;
    gap: var(--spacing-xs);
    font-size: 0.85rem;
    cursor: pointer;
  }

  .gradient-controls {
    display: flex;
    align-items: center;
    gap: var(--spacing-s);
    flex-wrap: wrap;
  }

  .editor-error {
    font-size: 0.8rem;
    color: var(--system-accent-color);
    overflow-wrap: anywhere;
    max-height: 4em;
    overflow: auto;
    flex-shrink: 0;
  }

  .action-buttons {
    display: flex;
    flex-shrink: 0;
    align-items: center;
    justify-content: flex-end;
    gap: var(--spacing-s);
  }
</style>
