export const defaultEmailTemplates={
  confirmation:{subject:'Your DefStar reservation is confirmed — {{property}}',title:'Thank you for your reservation!',intro:'Your reservation is confirmed and paid. We look forward to welcoming you.',bodyNote:'Your complete arrival guide, including driving directions, parking instructions, your private door code, Wi-Fi details and house manual, will be emailed to you the day before check-in. If you book on the day of arrival, please contact us for your arrival instructions.',closing:'Questions? Reply to this email or call (312) 391-8202. Please include your reservation number.'},
  arrival:{subject:'Your DefStar arrival guide — {{property}}',title:'Your arrival guide',intro:'We look forward to welcoming you! Here is everything you need for a smooth check-in.',bodyNote:'Please keep private access instructions secure. Contact us if you have any questions before arrival.',closing:'Questions? Reply to this email or call (312) 391-8202. Please include your reservation number.'}
};
const limits={subject:200,title:100,intro:1500,bodyNote:2500,closing:1200};
export function validateTemplate(kind,copy){
  if(!Object.hasOwn(defaultEmailTemplates,kind)||!copy||typeof copy!=='object'||Array.isArray(copy)||Object.keys(copy).length!==Object.keys(limits).length)return null;
  const result={};for(const [field,max] of Object.entries(limits)){const value=copy[field];if(typeof value!=='string'||!value.trim()||value.length>max||(field==='subject'&&/[\r\n]/.test(value)))return null;result[field]=value.trim();}return result;
}
export async function readEmailTemplates(client){
  const {rows}=await client.query('SELECT kind,copy,updated_at::text AS version FROM defstar.email_templates');
  return Object.fromEntries(Object.entries(defaultEmailTemplates).map(([kind,copy])=>{const saved=rows.find(row=>row.kind===kind),valid=validateTemplate(kind,saved?.copy);return [kind,{copy:valid||copy,version:saved?.version||null}];}));
}
