import { reduceDuplicatedClassesFromFunctionalComponentInjection } from '../../helpers/tailwindcss';
import { PluginConfigurationOptions } from '../../index';

describe('reduceDuplicatedClassesFromFunctionalComponentInjection', () => {
  const opts = { stripComments: false } as PluginConfigurationOptions;

  it('keeps a progressive-enhancement override after every fallback of the same specificity', async () => {
    // The shape Tailwind v4 + LightningCSS produce for a colour opacity modifier such as
    // `text-base-content/60`: a plain-colour fallback rule and an `@supports` override as
    // siblings. The component copy and the functional-component inject copy contain different
    // utility sets, so the minifier merged the fallback selectors into DIFFERENT selector
    // lists, while the `@supports` overrides are byte-identical.
    const injectCss = '.x,.muted{color:red}@supports (color:green){.muted{color:green}}';
    const componentCss = '.muted,.y{color:red}@supports (color:green){.muted{color:green}}';

    const css = await reduceDuplicatedClassesFromFunctionalComponentInjection(
      opts,
      'cascade-order.css',
      componentCss,
      injectCss,
    );

    // `.muted` must still resolve to the override: with equal specificity the last declaration
    // wins, so no plain `color:red` rule for `.muted` may appear after the last `@supports`
    // override. A selector-text based dedupe merges the identical overrides into the first copy
    // while the differently-merged fallback survives later - inverting the cascade so the
    // fallback wins and, in the Tailwind case, the opacity silently disappears.
    const lastOverrideIndex = css.lastIndexOf('color:green');
    expect(lastOverrideIndex).toBeGreaterThan(-1);

    const plainMutedRules = [...css.matchAll(/\.muted[^{}]*\{[^{}]*color:red/g)];
    for (const match of plainMutedRules) {
      expect(match.index).toBeLessThan(lastOverrideIndex);
    }
  });
});
