import postcssrc from 'postcss-load-config';
import cssnano from 'cssnano';
import mediaCombine from 'postcss-combine-media-query';
import discardComments from 'postcss-discard-comments';
import type { ChildNode, Container, Root } from 'postcss';

async function loadPlugins() {
  const ctx = { };

  try {
    const configPlugins = await postcssrc(ctx as unknown);
    return configPlugins.plugins;
  } catch (err) {
    if (err.message.startsWith('No PostCSS Config found in')) {
      return [];
    }

    throw new Error(
      `'stencil-tailwind-plugin' is not able to resolve modules required from configuration files. Make sure it is installed\nError: ${err.message}`,
      { cause: err },
    );
  }
}

function findIndexOfPlugin(configPlugins: postcssrc.ResultPlugin[], name: string) {
  return configPlugins.findIndex((plugin) => {
    if ('postcssPlugin' in plugin) {
      return plugin.postcssPlugin === name;
    }

    if (typeof plugin === 'function') {
      const createdPlugin = (plugin as typeof Function)();
      return 'postcssPlugin' in createdPlugin && createdPlugin.postcssPlugin === name;
    }

    return false;
  });
}

interface PostcssPlugins {
  before: postcssrc.ResultPlugin[];
  after: postcssrc.ResultPlugin[];
}

export function stripCommentsPlugin() {
  return discardComments({
    removeAll: true,
  });
}

/**
 * Removes nodes that reappear verbatim later in the same parent, keeping the LAST occurrence.
 *
 * This is the cascade-safe way to collapse the duplication created by concatenating the
 * functional-component css with the component css: for identical nodes `[A, B, A]` resolves
 * exactly like `[B, A]`, so dropping the earlier copy can never change which declaration wins.
 *
 * It replaces `postcss-combine-duplicated-selectors`, which merged rules by selector text into
 * the FIRST occurrence. That reorders declarations of equal specificity: Tailwind v4 emits a
 * colour opacity modifier (`text-base-content/60`) as a plain fallback rule plus an `@supports`
 * override, and its minifier merges the fallback selectors differently in each concatenated copy.
 * Combining by selector then pulled the identical `@supports` overrides into the first copy while
 * a differently-merged fallback survived after them - the fallback won and the opacity was
 * silently lost.
 *
 * At-rule statements without a body (e.g. `@layer a, b;`) are left alone: their first occurrence
 * establishes layer order, so removing an early one is not order-preserving.
 */
function discardExactDuplicatesKeepLast() {
  const dedupeChildren = (container: Container) => {
    const lastSeen = new Map<string, ChildNode>();

    container.each((node) => {
      if (node.type === 'comment') {
        return;
      }

      if (node.type === 'atrule' && node.nodes === undefined) {
        return;
      }

      const key = `${node.type}|${node.toString()}`;
      const earlier = lastSeen.get(key);

      if (earlier) {
        earlier.remove();
      }

      lastSeen.set(key, node);
    });

    container.each((node) => {
      if (node.type === 'rule' || node.type === 'atrule') {
        dedupeChildren(node as Container);
      }
    });
  };

  return {
    postcssPlugin: 'stencil-tailwind-plugin-discard-exact-duplicates',
    OnceExit(root: Root) {
      dedupeChildren(root);
    },
  };
}

export function getMinifyPlugins() {
  return [
    mediaCombine(),
    discardExactDuplicatesKeepLast(),
    cssnano(),
  ];
}

export async function getPostcssPlugins(): Promise<PostcssPlugins> {
  const configPlugins = await loadPlugins();

  const configPluginTailwindIdx = findIndexOfPlugin(configPlugins, '@tailwindcss/postcss');

  const beforeTailwind = configPluginTailwindIdx === -1 ? [] : configPlugins.slice(0, configPluginTailwindIdx);
  const afterTailwind = configPluginTailwindIdx === -1 ? configPlugins : configPlugins.slice(configPluginTailwindIdx + 1);

  return {
    before: beforeTailwind,
    after: afterTailwind,
  };
}
