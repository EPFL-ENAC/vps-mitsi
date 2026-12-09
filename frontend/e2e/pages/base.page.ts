import { expect, type Locator, type Page } from '@playwright/test';

/** Anything that can scope a locator: a `Page` or a section/dialog `Locator`. */
export type Scope = Page | Locator;

/** Defers the next action by `ms` so an `E2E_DEMO=1` walkthrough stays watchable. */
export async function demoPause(page: Page, ms = 450): Promise<void> {
    if (process.env.E2E_DEMO !== '1') return;
    await page.waitForTimeout(ms);
}

/** Waits for the view to settle; real wait, unlike {@link demoPause}. */
export async function settle(page: Page, ms = 900): Promise<void> {
    await page.waitForTimeout(ms);
}

/** The page title. Quasar renders it as `.text-h4`, not as a heading element. */
export function pageTitle(page: Page, title: string): Locator {
    return page.locator('.text-h4').getByText(title, { exact: true });
}

export async function expectRoute(page: Page, path: string): Promise<void> {
    await expect.poll(() => new URL(page.url()).hash).toBe(`#${path}`);
}

/** Footer buttons read "1 issue", "12 issues", or "All inputs are valid.". */
export function footerTrigger(page: Page, text: string | RegExp): Locator {
    return page.locator('footer button').filter({ hasText: text });
}

export async function gotoSection(page: Page, path: string): Promise<void> {
    await page.goto(`/#${path}`);
    await expectRoute(page, path);
    await settle(page);
}

/** Fills an input by label; some labels wrap the input next to a tooltip/suffix. */
export async function fillField(scope: Scope, label: string, value: string): Promise<void> {
    const target = scope.getByLabel(label, { exact: true }).first();
    const nested = target.locator('input, textarea');
    const input = (await nested.count()) > 0 ? nested.first() : target;

    await input.scrollIntoViewIfNeeded();
    await input.fill(value);
    // `fill` does not wait for the model, so read the value back before blurring.
    await expect(input).toHaveValue(value);
    await input.blur();
}

/** An input reached through its `data-field` hook; used by the fill-in-the-blank rows. */
export function field(scope: Scope, name: string): Locator {
    return scope.locator(`[data-field="${name}"]:not([data-row-id])`);
}

/** Opens a Quasar select by label; the menu may render outside the select's scope. */
export async function chooseOption(scope: Scope, label: string, option: string): Promise<void> {
    const select = scope.getByLabel(label, { exact: true });
    await select.scrollIntoViewIfNeeded();
    await select.click();
    await pickOption(scope, option);
}

/** Same, for an unlabelled select reached through its `data-field` hook. */
export async function chooseFieldOption(scope: Scope, name: string, option: string): Promise<void> {
    const select = field(scope, name);
    await select.scrollIntoViewIfNeeded();
    await select.click();
    await pickOption(scope, option);
}

async function pickOption(scope: Scope, option: string): Promise<void> {
    const inScope = scope.getByRole('option', { name: option, exact: true });
    const onPage = pageOf(scope).getByRole('option', { name: option, exact: true });
    const target = (await inScope.count()) > 0 ? inScope : onPage;

    await target.click();
    await expect(onPage).toHaveCount(0);
}

/** The owning page of any scope: a `Page` is its own page, a `Locator` exposes it. */
function pageOf(scope: Scope): Page {
    return isPage(scope) ? scope : scope.page();
}

/** A `Page` navigates; a `Locator` does not, which is all this needs to tell apart. */
function isPage(scope: Scope): scope is Page {
    return typeof (scope as Partial<Page>).goto === 'function';
}

/** Waits for every detail dialog to finish its leave transition. */
export async function expectNoOpenDialog(page: Page): Promise<void> {
    await expect(page.locator('.q-dialog')).toHaveCount(0, { timeout: 15_000 });
}

/** A results card, located through its header title. */
export function section(page: Page, title: string): Locator {
    return page
        .locator('.assessment-section')
        .filter({ has: page.locator('.assessment-section__title', { hasText: title }) });
}

/** Value of a read-only `DetailField`: the wrapper also holds the label. */
export function readonlyValue(scope: Locator, name: string): Locator {
    return scope.locator(`[data-field="${name}"] .text-body2`);
}

/** Asserts the ECharts canvases of one card really painted something. */
export async function expectChartsRendered(card: Locator): Promise<void> {
    const canvases = card.locator('canvas');
    await expect(canvases.first()).toBeVisible();

    const box = await canvases.first().boundingBox();
    expect(Math.round(box?.width ?? 0)).toBeGreaterThan(0);
    expect(Math.round(box?.height ?? 0)).toBeGreaterThan(0);

    // A chart that failed to lay out keeps the 300×150 canvas default size.
    const sizes = await canvases.evaluateAll((elements) =>
        elements.map((canvas) => ({
            width: (canvas as HTMLCanvasElement).width,
            height: (canvas as HTMLCanvasElement).height,
        })),
    );
    expect(sizes.some((size) => size.width > 300 && size.height > 150)).toBe(true);
}

/** Share of `target` currently inside the viewport (0 when not rendered). */
export async function isInViewport(target: Locator, page: Page, minRatio = 0): Promise<boolean> {
    const box = await target.boundingBox();
    const viewport = page.viewportSize();
    if (!box || !viewport) return false;

    const visibleWidth = Math.min(box.x + box.width, viewport.width) - Math.max(box.x, 0);
    const visibleHeight = Math.min(box.y + box.height, viewport.height) - Math.max(box.y, 0);
    if (visibleWidth <= 0 || visibleHeight <= 0) return false;

    return (visibleWidth * visibleHeight) / (box.width * box.height) >= minRatio;
}
