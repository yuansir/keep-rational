import { expect, test, type Page } from '@playwright/test';
import { audioState, fixtureAudio } from './helpers';
import { albums, getAlbumByName } from '../src/data/catalogue';
import { Mechanism, pickup, positionFor, sweep, trackAt } from '../src/deck/motion';

const screen = { width: 1586, height: 992 };
if (process.env.KR_RECORD_DEMO) test.use({ video: { mode: 'on', size: screen } });
const phase = (page: Page) => page.locator('.deck-viewport');
const deck = (page: Page) => page.getByRole('region', { name: '黑胶唱机', exact: true });
// Read the media element's recorded start of playback. currentTime has
// already advanced by the time a slower renderer returns the next frame.
async function playedFrom(page: Page) {
  const start = () =>
    page
      .locator('audio')
      .evaluate((a: HTMLAudioElement) => (a.played.length ? a.played.start(a.played.length - 1) : -1));
  await expect.poll(start).toBeGreaterThanOrEqual(0);
  return start();
}
const byName = (page: Page, name: string) => deck(page).getByRole('button', { name, exact: true });

test('the arm can clear the rim, and every groove maps back to the correct song', () => {
  const album = getAlbumByName('1701')!;
  for (const t of albums.flatMap((a) => a.tracks)) {
    for (const f of [0, 0.25, 0.5, 0.94]) {
      const pos = positionFor(t, f);
      const held = pickup(sweep(146 - 85 * pos));
      expect(held.offDisc).toBe(false);
      const selection = trackAt(t.albumName, held.point);
      expect(selection.track.id).toBe(t.id);
      expect(selection.progress).toBeCloseTo(f, 5);
    }
  }
  expect(pickup(sweep(151)).offDisc).toBe(true);
  const m = new Mechanism(album.name, false);
  m.cue(album.tracks[0]);
  for (let i = 0; i < 300; i++) m.step(1 / 60, album.tracks[0], 0, true, true);
  expect(m.phase).toBe('play');
  const before = m.angle;
  for (let i = 0; i < 108; i++) m.step(1 / 60, album.tracks[0], 0, true, true);
  expect(m.angle).toBeCloseTo(before, 5);
  m.stop();
  for (let i = 0; i < 110; i++) m.step(1 / 60, album.tracks[0], 0, false, true);
  expect(m.phase).toBe('stop');
  expect(m.rpm).toBe(0);
  expect(m.lift).toBe(0);
});

test.describe('interactive deck', () => {
  test.use({ reducedMotion: 'no-preference', viewport: screen });
  test.beforeEach(async ({ page }) => {
    await fixtureAudio(page);
    await page.goto('/');
    await expect(phase(page)).toHaveAttribute('data-phase', 'empty', { timeout: 12000 });
  });
  test('manual load, release past the rim, re-cue, pause and stop', async ({ page }, info) => {
    test.setTimeout(50000);
    await page.mouse.move(650, 151);
    await page.mouse.down();
    await page.mouse.move(685, 353, { steps: 6 });
    await expect(phase(page)).toHaveAttribute('data-phase', 'insert');
    await page.screenshot({ path: info.outputPath('drawing.jpg') });
    await page.mouse.move(700, 490, { steps: 6 });
    await page.mouse.up();
    await expect(phase(page)).toHaveAttribute('data-phase', 'play', { timeout: 14000 });
    await expect.poll(async () => (await audioState(page)).time).toBeGreaterThan(0.1);
    await page.screenshot({ path: info.outputPath('playing.jpg') });
    // The first song starts near the outer rim, screen coordinates of the headshell.
    await page.mouse.move(1066, 462);
    await page.mouse.down();
    await expect.poll(async () => (await audioState(page)).paused).toBe(true);
    await page.mouse.move(1316, 479, { steps: 9 });
    await expect(deck(page)).toContainText('松手归架');
    await page.mouse.up();
    await expect(phase(page)).toHaveAttribute('data-phase', 'stop', { timeout: 6500 });
    await expect(phase(page)).toHaveAttribute('data-seated', 'true');
    expect((await audioState(page)).time).toBeCloseTo(0, 1);
    expect((await audioState(page)).paused).toBe(true);
    await page.mouse.click(550, 827);
    await expect(phase(page)).toHaveAttribute('data-phase', 'play', { timeout: 6000 });
    await page.mouse.click(674, 827);
    await expect(phase(page)).toHaveAttribute('data-phase', 'pause');
    await page.mouse.click(775, 827);
    await expect(phase(page)).toHaveAttribute('data-phase', 'stop');
    expect((await audioState(page)).paused).toBe(true);
  });
  test('queue, transport commands, platter change, and playback queue', async ({ page }, info) => {
    test.setTimeout(45000);
    await page.mouse.click(550, 828);
    await expect(phase(page)).toHaveAttribute('data-phase', 'insert');
    expect((await audioState(page)).paused).toBe(true);
    await expect(phase(page)).toHaveAttribute('data-phase', 'play', { timeout: 16000 });
    await page.mouse.click(871, 827);
    await expect.poll(async () => decodeURI((await audioState(page)).src)).toContain('鼠说');
    await expect(phase(page)).toHaveAttribute('data-phase', 'play', { timeout: 6500 });
    await page.mouse.click(427, 827);
    await expect.poll(async () => decodeURI((await audioState(page)).src)).toContain('大象');
    await byName(page, '唱片架').click();
    await expect(phase(page)).toHaveAttribute('data-rack', 'open', { timeout: 9000 });
    await page.screenshot({ path: info.outputPath('shelf.jpg') });
    await byName(page, '梵高先生').click();
    await expect(byName(page, '播放整张')).toBeVisible();
    await page.waitForTimeout(850);
    await page.screenshot({ path: info.outputPath('album.jpg') });
    await byName(page, '播放整张').click();
    await expect(phase(page)).toHaveAttribute('data-carry', 'yes');
    await expect(phase(page)).toHaveAttribute('data-phase', 'remove', { timeout: 8000 });
    await expect(phase(page)).toHaveAttribute('data-phase', 'insert', { timeout: 8500 });
    await expect(phase(page)).toHaveAttribute('data-phase', 'play', { timeout: 15000 });
    await page.mouse.move(1346, 824);
    await page.mouse.down();
    await page.mouse.move(1346, 884, { steps: 4 });
    await page.mouse.up();
    expect((await audioState(page)).volume).toBeLessThan(0.6);
    await byName(page, '队列').click();
    await expect(page.getByRole('dialog', { name: '播放队列' })).toBeVisible();
  });
  test('browse all albums and search without leaving the room', async ({ page }, info) => {
    test.setTimeout(50000);
    await page.screenshot({ path: info.outputPath('empty.jpg') });
    await byName(page, '唱片架').click();
    const seen = new Set<string>();
    for (let i = 0; i < 3; i++) {
      await expect(page.locator('.rack-grid')).toBeVisible();
      for (const name of await page.locator('.rack-grid button').allTextContents()) seen.add(name);
      if (i < 2) await byName(page, '下一架').click();
    }
    expect(seen.size).toBe(23);
    await byName(page, '回到唱机').last().click();
    await byName(page, '音乐库').click();
    await page.getByRole('searchbox').fill('热河');
    await expect(page.getByRole('button', { name: '播放 热河' }).first()).toBeVisible();
    await page.screenshot({ path: info.outputPath('library.jpg') });
    await page.getByRole('button', { name: '播放 热河', exact: true }).first().click();
    await expect(phase(page)).toHaveAttribute('data-phase', 'play', { timeout: 17000 });
    await page.screenshot({ path: info.outputPath('rehe.jpg') });
    await byName(page, '歌词').click();
    await expect(page.locator('#player-lyrics')).toBeVisible();
    await page.waitForTimeout(900);
    await page.screenshot({ path: info.outputPath('lyrics.jpg') });
    expect((await audioState(page)).paused).toBe(false);
    await byName(page, '关闭面板').click();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(550);
    await page.screenshot({ path: info.outputPath('mobile.jpg') });
    await byName(page, '唱片架').click();
    await expect(phase(page)).toHaveAttribute('data-rack', 'open', { timeout: 6500 });
    await page.screenshot({ path: info.outputPath('mobile-shelf.jpg') });
  });
});

test.describe('taking a jacket from the rack', () => {
  test.use({ reducedMotion: 'no-preference', viewport: { width: 390, height: 844 }, hasTouch: true });
  test('drag to play, then stop by picking up the arm on a small screen', async ({ page }, info) => {
    test.setTimeout(43000);
    await fixtureAudio(page);
    await page.goto('/#/library');
    await expect(phase(page)).toHaveAttribute('data-rack', 'open', { timeout: 12500 });
    const album = byName(page, '梵高先生');
    const box = (await album.boundingBox())!;
    const x = box.x + box.width / 2,
      y = box.y + box.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y + 124, { steps: 9 });
    await expect(page.locator('.rack-footer')).toContainText('松手播放');
    await page.mouse.up();
    await expect(phase(page)).toHaveAttribute('data-carry', 'yes');
    await expect(phase(page)).toHaveAttribute('data-phase', 'play', { timeout: 16000 });
    await expect.poll(async () => (await audioState(page)).time).toBeGreaterThan(0.2);
    await page.screenshot({ path: info.outputPath('mobile-playing.jpg') });
    await page.mouse.move(262, 334);
    await page.mouse.down();
    await page.mouse.move(378, 326, { steps: 7 });
    await expect(deck(page)).toContainText('松手归架');
    await page.mouse.up();
    await expect(phase(page)).toHaveAttribute('data-phase', 'stop', { timeout: 5000 });
    expect((await audioState(page)).paused).toBe(true);
    expect((await audioState(page)).time).toBeCloseTo(0, 1);
    await page.setViewportSize({ width: 820, height: 1024 });
    await byName(page, '唱片架').tap();
    await expect(phase(page)).toHaveAttribute('data-rack', 'open');
    await page.screenshot({ path: info.outputPath('tablet.jpg') });
    await byName(page, '你好，郑州').tap();
    await expect(byName(page, '播放整张')).toBeVisible();
    await byName(page, '播放整张').tap();
    await expect(phase(page)).toHaveAttribute('data-phase', 'remove');
    await byName(page, '唱机停止').tap();
    await page.waitForTimeout(1400);
    expect((await audioState(page)).paused).toBe(true);
    expect((await audioState(page)).time).toBeCloseTo(0, 1);
  });
});

test.describe('public audio on the physical deck', () => {
  test.use({ reducedMotion: 'no-preference', viewport: screen });
  test('@live the needle lands and the real recording advances', async ({ page }, info) => {
    test.setTimeout(80000);
    await page.goto('/');
    await expect(phase(page)).toHaveAttribute('data-phase', 'empty', { timeout: 13000 });
    await byName(page, '曲目').click();
    await page.locator('[data-track="track-12"]').click();
    await expect.poll(async () => (await audioState(page)).time, { timeout: 57000 }).toBeGreaterThan(1);
    expect((await audioState(page)).duration).toBeGreaterThan(60);
    await expect(phase(page)).toHaveAttribute('data-phase', 'play');
    await page.screenshot({ path: info.outputPath('real-song.jpg') });
    await page.mouse.click(775, 827);
    await expect(phase(page)).toHaveAttribute('data-phase', 'stop');
    expect((await audioState(page)).paused).toBe(true);
    await expect(phase(page)).toHaveAttribute('data-seated', 'true');
    await page.mouse.move(1345, 493);
    await page.mouse.down();
    await page.mouse.move(1006, 469, { steps: 12 });
    const display = page.locator('.deck-guide [role=status]');
    await expect(display).toContainText('03　定西');
    const preview = await display.innerText();
    const m = preview.match(/(\d+):(\d+) \/ /)!;
    await page.screenshot({ path: info.outputPath('seek-preview.jpg') });
    await page.mouse.up();
    await expect(phase(page)).toHaveAttribute('data-phase', 'play', { timeout: 23000 });
    await expect.poll(async () => (await audioState(page)).paused).toBe(false);
    const actual = await audioState(page);
    const seconds = Number(m[1]) * 60 + Number(m[2]);
    expect(decodeURI(actual.src)).toContain('定西');
    expect(seconds).toBeGreaterThan(1);
    const start = await playedFrom(page);
    expect(Math.abs(start - seconds)).toBeLessThan(1.05);
    console.log(info.project.name, 'cue', preview, 'played from seconds', start);
    await page.screenshot({ path: info.outputPath('seek-play.jpg') });
    await page.mouse.click(775, 827);
    await expect(phase(page)).toHaveAttribute('data-seated', 'true');
    expect((await audioState(page)).time).toBe(0);
  });
});

test.describe('continuous room tour', () => {
  const record = !!process.env.KR_RECORD_DEMO;
  test.use({ reducedMotion: 'no-preference', viewport: screen });
  test('returns the needle to the rest and preserves the room when browsing', async ({ page }, info) => {
    test.setTimeout(85000);
    const errors: string[] = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await fixtureAudio(page);
    await page.goto('/');
    await expect(phase(page)).toHaveAttribute('data-phase', 'empty', { timeout: 11000 });
    const rest = async (ms: number) => {
      if (record) await page.waitForTimeout(ms);
    };
    await rest(800);
    await byName(page, '唱片架').click();
    await expect(phase(page)).toHaveAttribute('data-rack', 'open');
    await rest(950);
    await byName(page, '1701').hover();
    await rest(520);
    await byName(page, '1701').click();
    await rest(1320);
    await page.locator('[data-track="track-12"]').click();
    await page.mouse.move(1440, 140);
    await expect(phase(page)).toHaveAttribute('data-carry', 'yes');
    await expect(phase(page)).toHaveAttribute('data-phase', 'insert');
    await expect(phase(page)).toHaveAttribute('data-phase', 'play', { timeout: 14000 });
    await expect.poll(async () => (await audioState(page)).time).toBeGreaterThan(0.4);
    await rest(1300);
    await byName(page, '唱片架').click();
    await expect(phase(page)).toHaveAttribute('data-rack', 'open');
    expect((await audioState(page)).paused).toBe(false);
    await rest(520);
    await byName(page, '梵高先生').click();
    await rest(1100);
    await byName(page, '播放整张').click();
    await page.mouse.move(1440, 140);
    await expect(phase(page)).toHaveAttribute('data-phase', 'remove', { timeout: 9000 });
    if (record) await page.screenshot({ path: info.outputPath('change.jpg') });
    await expect(phase(page)).toHaveAttribute('data-album', '梵高先生', { timeout: 9000 });
    await expect(phase(page)).toHaveAttribute('data-phase', 'play', { timeout: 15000 });
    await rest(1350);
    await page.mouse.move(1066, 462);
    await page.mouse.down();
    await page.mouse.move(1320, 471, { steps: record ? 36 : 7 });
    await rest(280);
    await page.mouse.up();
    await page.mouse.move(1465, 188);
    await expect(phase(page)).toHaveAttribute('data-phase', 'stop', { timeout: 6000 });
    await rest(900);
    await expect(phase(page)).toHaveAttribute('data-seated', 'true');
    await page.screenshot({ path: info.outputPath('seated.jpg') });
    // Grab the shell from the saddle, and check a drop on another song.
    await page.mouse.move(1345, 493);
    await page.mouse.down();
    await page.mouse.move(1025, 473, { steps: record ? 32 : 9 });
    await expect(deck(page)).toContainText('03　梵高先生');
    await expect(phase(page)).toHaveAttribute('data-seated', 'false');
    await rest(620);
    await page.screenshot({ path: info.outputPath('cue.jpg') });
    await page.mouse.up();
    await expect(phase(page)).toHaveAttribute('data-phase', 'play', { timeout: 5600 });
    await expect.poll(async () => (await audioState(page)).time).toBeGreaterThan(1);
    expect(decodeURI((await audioState(page)).src)).toContain('梵高先生');
    await rest(820);
    await page.mouse.click(775, 827);
    await expect(phase(page)).toHaveAttribute('data-seated', 'true');
    await rest(700);
    expect((await audioState(page)).paused).toBe(true);
    expect((await audioState(page)).time).toBe(0);
    expect(errors).toEqual([]);
  });
});

test.describe('accurate cueing', () => {
  test.use({ reducedMotion: 'no-preference', viewport: screen });
  test('drag between grooves, refine within a track, and check the real seek fraction', async ({
    page,
  }, info) => {
    test.setTimeout(65000);
    await fixtureAudio(page);
    await page.goto('/');
    await expect(phase(page)).toHaveAttribute('data-phase', 'empty', { timeout: 14000 });
    await page.mouse.click(550, 827);
    await expect(phase(page)).toHaveAttribute('data-phase', 'play', { timeout: 13000 });
    await page.mouse.click(775, 827);
    await expect(phase(page)).toHaveAttribute('data-seated', 'true');
    await page.mouse.move(1345, 493);
    await page.mouse.down();
    await page.mouse.move(1006, 469, { steps: 10 });
    const display = page.locator('.deck-guide [role=status]');
    await expect(display).toContainText('03　定西');
    await page.mouse.move(1006, 588, { steps: 6 });
    await expect(display).toContainText('微调');
    const readPreview = async () => {
      const time = (await display.innerText()).match(/(\d+):(\d+) \/ (\d+):(\d+)/)!;
      return (Number(time[1]) * 60 + Number(time[2])) / (Number(time[3]) * 60 + Number(time[4]));
    };
    const before = await readPreview();
    await page.mouse.move(966, 588, { steps: 4 });
    const after = await readPreview();
    expect(after - before).toBeCloseTo(0.1, 1);
    await page.screenshot({ path: info.outputPath('fine.jpg') });
    await page.mouse.up();
    await expect(phase(page)).toHaveAttribute('data-phase', 'play', { timeout: 6000 });
    await expect.poll(async () => (await audioState(page)).paused).toBe(false);
    const audio = await audioState(page);
    expect(decodeURI(audio.src)).toContain('定西');
    const start = await playedFrom(page);
    expect(Math.abs(start / audio.duration - after)).toBeLessThan(0.008);
    await page.mouse.click(775, 827);
    await expect(phase(page)).toHaveAttribute('data-seated', 'true');
    await expect(phase(page)).toHaveAttribute('data-phase', 'stop');
    expect((await audioState(page)).time).toBe(0);
  });
});
