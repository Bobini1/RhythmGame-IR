import { expect, it, vi } from 'vitest';
import { render } from 'vitest-browser-svelte';
import { page } from '@vitest/browser/context';
import type { ComponentProps } from 'svelte';
import Bokutachi from './bokutachi.svelte';

vi.mock('$lib/i18n', () => ({
	t: {
		subscribe: (fn: (value: (key: string) => string) => void) => {
			fn((key) => key);
			return () => {};
		}
	}
}));

function mountSetting(pmsController: boolean, onPmsChange: (enabled: boolean) => Promise<void>) {
	render(Bokutachi, {
		id: 123,
		pmsController,
		onPmsChange,
		onConnect: vi.fn(),
		onDisconnect: vi.fn(),
		manageHref: 'https://boku.tachi.ac',
		syncForm: { pending: 0 } as ComponentProps<typeof Bokutachi>['syncForm']
	});
	return page.getByRole('checkbox');
}

it('switches from keyboard to controller and back', async () => {
	const save = vi.fn(async () => {});
	const checkbox = mountSetting(false, save);
	await expect.element(checkbox).not.toBeChecked();
	await checkbox.click();
	await expect.element(checkbox).toBeChecked();
	await checkbox.click();
	await expect.element(checkbox).not.toBeChecked();
	expect(save.mock.calls).toEqual([[true], [false]]);
});

it('restores the saved controller setting if the update fails', async () => {
	const save = vi.fn().mockRejectedValue(new Error('offline'));
	const checkbox = mountSetting(true, save);
	await expect.element(checkbox).toBeChecked();
	await checkbox.click();
	await expect.element(checkbox).toBeChecked();
	expect(save).toHaveBeenCalledWith(false);
});
