const themeNames = ['lt1','dk1','lt2','dk2','accent1','accent2','accent3','accent4','accent5','accent6','hlink','folHlink'];
const indexed = ['000000','FFFFFF','FF0000','00FF00','0000FF','FFFF00','FF00FF','00FFFF'];
function hexColor(color, theme) {
  if (!color) return;
  const hex = color.argb?.slice(-6) || theme[color.theme] || indexed[color.indexed % 8];
  if (!hex || !/^[a-f\d]{6}$/i.test(hex)) return;
  if (!color.tint) return '#' + hex;
  const rgb = hex.match(/../g).map(n => parseInt(n,16)/255);
  const low = Math.min(...rgb), high = Math.max(...rgb), light = (low+high)/2;
  const next = color.tint < 0 ? light*(1+color.tint) : light+(1-light)*color.tint;
  const scale = Math.min(next,1-next)/(Math.min(light,1-light)||1);
  return '#' + rgb.map(n=>Math.round(255*(next+(n-light)*scale)).toString(16).padStart(2,'0')).join('');
}
function valueText(v, format) {
  if (v == null) return '';
  if (v instanceof Date) return v.toISOString().slice(0,10);
  if (typeof v === 'object') {
    if (v.richText) return v.richText.map(t=>t.text).join('');
    if (v.formula || v.sharedFormula) return valueText(v.result, format);
    return String(v.text ?? v.error ?? '');
  }
  if (typeof v==='number' && /^0%$/.test(format)) return Math.round(v*100)+'%';
  return String(v);
}
export function rosterSnapshot(book, sheet) {
  const xml=book._themes?.theme1 || '';
  const theme=themeNames.map(key=>xml.match(new RegExp('<a:'+key+'><a:(?:srgbClr val|sysClr[^>]*lastClr)="([a-fA-F0-9]{6})"'))?.[1]);
  const rows=[],cols=[],cells=[],styles=[],styleIds=new Map(),merges=[];
  if (!sheet.rowCount || !sheet.columnCount || sheet.rowCount*sheet.columnCount>150000) throw Error('시트 범위가 비어 있거나 너무 커요.');
  for(let i=1;i<=sheet.rowCount;i++) {
    const row=sheet.getRow(i);
    if(!row.hidden) rows.push([i,row.height||sheet.properties.defaultRowHeight||15]);
  }
  for(let i=1;i<=sheet.columnCount;i++) {
    const col=sheet.getColumn(i);
    if(!col.hidden) cols.push([i,col.width||sheet.properties.defaultColWidth||8.43]);
  }
  for(const range of Object.values(sheet._merges)) {
    const {top,left,bottom,right}=range.model;
    merges.push([top,left,bottom,right]);
  }
  for(const [r] of rows) for(const [c] of cols) {
    const cell=sheet.getRow(r).findCell(c);
    if(!cell || cell.type===1) continue;
    const {font={},alignment={},fill={},border={}}=cell.style;
    const style={backgroundColor:fill.pattern==='solid'?hexColor(fill.fgColor,theme):undefined,color:hexColor(font.color,theme),fontSize:font.size?font.size+'pt':undefined,fontWeight:font.bold?'bold':undefined,fontStyle:font.italic?'italic':undefined,
      textAlign:alignment.horizontal,verticalAlign:alignment.vertical==='middle'?'middle':alignment.vertical,
      whiteSpace:alignment.wrapText?'pre-wrap':undefined,fontFamily:font.name};
    for(const side of ['top','right','bottom','left']) {
      const b=border[side]; if(!b?.style) continue;
      const width=/thick/.test(b.style)?3:/medium|double/i.test(b.style)?2:1;
      style['border'+side[0].toUpperCase()+side.slice(1)]=width+'px '+(/dash/i.test(b.style)?'dashed':b.style==='dotted'?'dotted':b.style==='double'?'double':'solid')+' '+(hexColor(b.color,theme)||'#222');
    }
    const t=valueText(cell.value,cell.numFmt);
    const key=JSON.stringify(style);
    if(!t && key==='{}') continue;
    if(!styleIds.has(key)){styleIds.set(key,styles.length);styles.push(style)}
    cells.push([r,c,t,styleIds.get(key)]);
  }
  return {sheet:sheet.name,rows,cols,cells,styles,merges,grid:sheet.views[0]?.showGridLines!==false};
}
