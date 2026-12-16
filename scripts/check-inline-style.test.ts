import { describe, expect, it } from 'vitest';
import { checkInlineStyle } from './check-inline-style';

const check = (source: string, path = 'src/features/demo/demo.tsx') => checkInlineStyle([{ path, source }]);

describe('style inline', () => {
  it('reprova style em elemento nativo, com arquivo e linha', () => {
    const errors = check(`export const A = () => (\n  <div style={{ width: 4 }}>x</div>\n);`);
    expect(errors).toHaveLength(1);
    expect(errors[0]).toMatch(/^src\/features\/demo\/demo\.tsx:2 prop `style`/);
  });

  it('reprova style em componente nosso ou de terceiros', () => {
    expect(check(`export const A = () => <Tabs style={{ '--x': 1 }} />;`)).toHaveLength(1);
  });

  it('reprova style com texto fixo e conta cada ocorrência', () => {
    expect(check(`export const A = () => <><i style="a:b" /><b style={s} /></>;`)).toHaveLength(2);
  });

  it('aprova className, data-style e o nome em texto ou objeto', () => {
    const source = `const style = 1;\nexport const A = () => <div className="x" data-style="y" title="style">{String(style)}</div>;`;
    expect(check(source)).toEqual([]);
  });

  it('aprova useCssVar', () => {
    const source = `export function A() {\n  const ref = useRef(null);\n  useCssVar(ref, '--p', '1');\n  return <div ref={ref} />;\n}`;
    expect(check(source)).toEqual([]);
  });

  it('acusa erro de sintaxe em vez de passar calado', () => {
    expect(check(`export const A = () => <div style={ />;`).length).toBeGreaterThan(0);
  });
});
