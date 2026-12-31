import {readEmailTemplates,validateTemplate} from './email-template-copy.mjs';
import {confirmationMessage,arrivalMessage,checkoutMessage} from './confirmation-email.mjs';
const fail=(status,message)=>Object.assign(Error(message),{status});
const property='nickel-plate-beach-cottage';
export function emailTemplatesAdmin({pool}){
  async function get(){return {templates:await readEmailTemplates(pool)};}
  async function save(input){
    const {kind,version=null}=input;const copy=validateTemplate(kind,input.copy);
    if(!copy||(version!==null&&(typeof version!=='string'||version.length>100)))throw fail(400,'Check the template fields and their lengths.');
    const args=[kind,JSON.stringify(copy)];
    const {rows}=version===null?await pool.query(`INSERT INTO defstar.email_templates(kind,copy) VALUES($1,$2::jsonb) ON CONFLICT DO NOTHING RETURNING updated_at::text AS version`,args):await pool.query(`UPDATE defstar.email_templates SET copy=$2::jsonb,updated_at=clock_timestamp() WHERE kind=$1 AND updated_at::text=$3 RETURNING updated_at::text AS version`,[...args,version]);
    if(!rows.length)throw fail(409,'This template was updated by someone else. Refresh it before saving.');
    return {ok:true,copy,version:rows[0].version};
  }
  function preview(input){
    const {kind}=input;const copy=validateTemplate(kind,input.copy);if(!copy)throw fail(400,'Complete all template fields to preview.');
    const config={from:'info@example.invalid',replyTo:'reply@example.invalid',templates:{[kind]:{copy}},arrival:{[property]:{address:'Sample address — inserted for the booked property',directions:'Property-specific driving directions',parking:'Property-specific parking instructions and diagram',entry:'Property-specific entry instructions'}},manual:[{title:'House manual',body:'The house manual is inserted automatically.'}],wifi:{network:'Sample Wi-Fi network',password:'Sample Wi-Fi password'},doorCodes:{[property]:'0000'},marketingFooter:{postalAddress:'[Business mailing address — required before sending]',unsubscribeUrl:'https://example.invalid/unsubscribe'}};
    const row={recipient:'guest@example.invalid',property_slug:property,name:'Nickel Plate Beach Cottage',reference:'DS-PREVIEW',check_in:'2027-06-10',check_out:'2027-06-12',guests:2,bringing_pets:false,lodging_cents:20000,discount_cents:0,cleaning_cents:13500,pet_fee_cents:0,tax_cents:1400,amount_cents:34900,security_required_cents:25000,security_status:'authorized',terms:{}};
    const result=kind==='arrival'?arrivalMessage(row,config):kind==='checkout'?checkoutMessage(row,config):confirmationMessage(row,config);return {subject:result.subject,html:result.html,text:result.text};
  }
  return {get,save,preview};
}
