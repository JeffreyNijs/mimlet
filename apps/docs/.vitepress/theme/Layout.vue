<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted } from 'vue';
import DefaultTheme from 'vitepress/theme';
import { useData, withBase } from 'vitepress';
const { page, frontmatter } = useData();
const markdown = computed(() => withBase(`/${page.value.relativePath}`));

// VitePress 1.6's local-search overlay uses role="button" around interactive
// controls. Keep its search/focus implementation, but expose the overlay as a
// labelled modal. The overlay is teleported and created only when opened.
let searchObserver: MutationObserver | undefined;
let background: HTMLElement | undefined;
let previousInert = false;
let stopSearchTracking: (() => void) | undefined;
function restoreBackground() {
  if (background) background.inert = previousInert;
  background = undefined;
}
onMounted(() => {
  const document = globalThis.document;
  const getOverlay = () => document.querySelector('.VPLocalSearchBox');
  let searchOpen = false;
  let opener: HTMLElement | undefined;
  let followingResult = false;
  let focusFrame: number | undefined;
  const cancelFocusReturn = () => {
    if (focusFrame !== undefined) globalThis.cancelAnimationFrame(focusFrame);
    focusFrame = undefined;
  };
  const recordOpener = (element: HTMLElement | undefined) => {
    cancelFocusReturn();
    opener = element;
    followingResult = false;
  };
  // Capture before VitePress opens the teleported modal and focuses its input.
  const onClick = (event: MouseEvent) => {
    const target = event.target;
    if (!(target instanceof Element)) return;
    const overlay = getOverlay();
    if (overlay) {
      if (overlay.contains(target) && target.closest('a.result')) followingResult = true;
    } else {
      const button = target.closest<HTMLElement>('#local-search button.DocSearch-Button');
      if (button) recordOpener(button);
    }
  };
  const onKeyDown = (event: KeyboardEvent) => {
    const overlay = getOverlay();
    const target = event.target;
    if (overlay) {
      // Match VitePress's Enter selection: non-submit buttons retain their own action.
      if (
        event.key === 'Enter' &&
        !event.isComposing &&
        !(target instanceof HTMLButtonElement && target.type !== 'submit') &&
        overlay.querySelector('a.result.selected')
      ) {
        followingResult = true;
      }
      return;
    }
    const editing =
      target instanceof HTMLElement &&
      (target.isContentEditable || ['INPUT', 'SELECT', 'TEXTAREA'].includes(target.tagName));
    if (
      (event.key === 'k' && (event.ctrlKey || event.metaKey)) ||
      (event.key === '/' && !editing)
    ) {
      const active = document.activeElement;
      recordOpener(active instanceof HTMLElement && active !== document.body ? active : undefined);
    }
  };
  document.addEventListener('click', onClick, true);
  document.addEventListener('keydown', onKeyDown, true);
  stopSearchTracking = () => {
    cancelFocusReturn();
    document.removeEventListener('click', onClick, true);
    document.removeEventListener('keydown', onKeyDown, true);
  };
  const labelSearch = () => {
    const overlay = getOverlay();
    if (!overlay) {
      restoreBackground();
      if (!searchOpen) return;
      searchOpen = false;
      const returnTo = opener;
      opener = undefined;
      // Search's native focus trap returns focus before our inert background is
      // restored. Retry only on dismissal and only if nothing else took focus.
      if (returnTo && !followingResult) {
        focusFrame = globalThis.requestAnimationFrame(() => {
          focusFrame = undefined;
          if (
            returnTo.isConnected &&
            !getOverlay() &&
            (document.activeElement === document.body || document.activeElement === returnTo)
          ) {
            returnTo.focus({ preventScroll: true });
          }
        });
      }
      followingResult = false;
      return;
    }
    searchOpen = true;
    if (!background) {
      background = globalThis.document.querySelector<HTMLElement>('.Layout') ?? undefined;
      if (background) {
        previousInert = background.inert;
        background.inert = true;
      }
    }
    // The mobile close control is inside a form; it must not select a result on Enter.
    overlay.querySelector('.back-button')?.setAttribute('type', 'button');
    overlay.setAttribute('role', 'dialog');
    overlay.setAttribute('aria-modal', 'true');
    overlay.setAttribute('aria-label', 'Search Mimlet documentation');
    for (const attribute of ['aria-labelledby', 'aria-expanded', 'aria-haspopup', 'aria-owns']) {
      overlay.removeAttribute(attribute);
    }
    // The result itself is the option, rather than an option containing a link.
    // Preserve the IDs consumed by VitePress's active-descendant keyboard logic.
    for (const result of overlay.querySelectorAll<HTMLAnchorElement>('a.result')) {
      const row = result.parentElement;
      result.setAttribute('role', 'option');
      result.id = `localsearch-item-${result.dataset.index}`;
      const selected = String(result.classList.contains('selected'));
      if (result.getAttribute('aria-selected') !== selected) {
        result.setAttribute('aria-selected', selected);
      }
      row?.setAttribute('role', 'presentation');
      row?.removeAttribute('aria-selected');
      row?.removeAttribute('id');
    }
    for (const key of overlay.querySelectorAll('kbd[aria-label]')) {
      key.setAttribute('role', 'img');
    }
  };
  searchObserver = new MutationObserver(labelSearch);
  searchObserver.observe(globalThis.document.body, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['aria-selected', 'class', 'data-index'],
  });
  labelSearch();
});
onBeforeUnmount(() => {
  searchObserver?.disconnect();
  stopSearchTracking?.();
  restoreBackground();
});
</script>

<template>
  <DefaultTheme.Layout>
    <template #doc-before>
      <div v-if="frontmatter.layout !== 'page'" class="reading-tools">
        <span>Published beta · latest tag</span>
        <a :href="markdown">Read as Markdown <span aria-hidden="true">↗</span></a>
      </div>
    </template>
  </DefaultTheme.Layout>
</template>
