import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const readProjectFile = (file: string): string =>
  readFileSync(resolve(__dirname, '../..', file), 'utf8');

describe('Public downloads', () => {
  const metadata = JSON.parse(readProjectFile('package.json')) as {
    repository: { url: string };
    homepage: string;
    bugs: { url: string };
    build: {
      publish: { provider: string; owner: string; repo: string };
      nsis: { artifactName: string };
      deb: { artifactName: string };
    };
  };
  const { build } = metadata;
  const project = 'https://github.com/agb/tora';

  it('uses the same repository for package metadata, releases and support', () => {
    expect(build.publish).toEqual({ provider: 'github', owner: 'agb', repo: 'tora' });
    expect(metadata.repository.url).toBe(`git+${project}.git`);
    expect(metadata.homepage).toBe(`${project}#readme`);
    expect(metadata.bugs.url).toBe(`${project}/issues`);
  });

  it.each(['README.md', 'website/index.html'])(
    'links to both latest installers from %s', file => {
      const source = readProjectFile(file);
      for (const { artifactName } of [build.nsis, build.deb]) {
        expect(source).toContain(`${project}/releases/latest/download/${artifactName}`);
      }
    },
  );

  it('includes the tested popup, dashboard and language settings screenshots', () => {
    const readme = readProjectFile('README.md');
    for (const name of ['popup', 'dashboard', 'translation-settings']) {
      const file = `tests/e2e/app-smoke.test.ts-snapshots/${name}-linux.png`;
      expect(readme).toContain(file);
      expect(readFileSync(resolve(__dirname, '../..', file)).subarray(1, 4).toString()).toBe('PNG');
    }
  });
});
