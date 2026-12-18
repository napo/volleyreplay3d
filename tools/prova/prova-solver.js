const S=require('../calib-solver.js'),D=require('./punti_sintetici.json');
for (const [name,key,sub] of [['esatti, 22 punti','image',null],['rumore 1 px, 22 punti','noisy',null],['rumore 1 px, solo pallavolo 14 punti','noisy',14],['rumore 1 px, 4 angoli + 4 rete','noisy','min']]) {
  let pts=D.pts.map(q=>({id:q.id,world:q.world,image:q[key]}));
  if (sub===14) pts=pts.slice(0,14); if (sub==='min') pts=pts.filter(q=>/^g.*(-9|9)$/.test(q.id)||/^n/.test(q.id));
  const r=S.calibrate(pts,1280,720);
  const err=D.tests.map((X,i)=>{const u=S.project(r.params,X);return Math.hypot(u[0]-D.tests_uv[i][0],u[1]-D.tests_uv[i][1]);});
  console.log(name,'| n',pts.length,'| rms',r.rms.toFixed(2),'|',r.model,'| f',r.params.f.toFixed(0),'(vero',D.truth.f.toFixed(0)+') | camera',r.camera.map(x=>x.toFixed(2)).join(','),'(vera',D.truth.C.map(x=>x.toFixed(2)).join(',')+') | errore su punti di prova px',err.map(x=>x.toFixed(1)).join(' '));
}
