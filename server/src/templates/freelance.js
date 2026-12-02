import { C, opt, money, nw, ph, fmtDate, jurisdictionQs, disputeQs, disputeClauses, sumMilestones } from './common.js';

const questions = [
  { id: 'clientName', group: 'Parties', label: "What is the client's name (person or company)?", type: 'text', placeholder: 'e.g. Acme Pvt. Ltd.' },
  { id: 'freelancerName', group: 'Parties', label: 'What is the freelancer\'s name?', type: 'text', placeholder: 'e.g. Riya Sharma' },
  { id: 'effectiveDate', group: 'Parties', label: 'When does the agreement start?', type: 'date' },
  { id: 'scope', group: 'Work', label: 'What work will the freelancer do?', type: 'textarea', placeholder: 'e.g. Design and build a 5-page website...', help: 'Describe it in your own words. The AI will turn it into a clause.' },
  { id: 'scopeDetail', group: 'Work', label: 'Can you list the specific deliverables?', type: 'textarea', placeholder: 'e.g. Home page, About page, Contact form, mobile layout', when: (a) => (a.scope || '').trim().length < 60, why: 'Your description is short. Vague scope is the top cause of freelance disputes.', skippable: true },
  { id: 'projectType', group: 'Work', label: 'Is this a one-time project or ongoing work?', type: 'select', options: [opt('fixed', 'One-time project with a deadline'), opt('ongoing', 'Ongoing / retainer')], default: 'fixed' },
  { id: 'deadline', group: 'Work', label: 'What is the final delivery deadline?', type: 'date', when: (a) => a.projectType === 'fixed', why: 'One-time projects need a clear end date.', skippable: true },
  { id: 'revisions', group: 'Work', label: 'How many rounds of revisions are included?', type: 'number', min: 0, default: 2, help: 'Extra revisions are charged separately.' },
  { id: 'currency', group: 'Money', label: 'Which currency?', type: 'select', options: [opt('INR', '₹ INR'), opt('USD', '$ USD'), opt('EUR', '€ EUR'), opt('GBP', '£ GBP')], default: 'INR' },
  { id: 'feeStructure', group: 'Money', label: 'How will the freelancer be paid?', type: 'select', options: [opt('fixed', 'Fixed total fee'), opt('milestone', 'In milestones'), opt('hourly', 'Hourly rate')], default: 'fixed' },
  { id: 'totalFee', group: 'Money', label: 'What is the total fee?', type: 'number', min: 0, when: (a) => a.feeStructure === 'fixed' || a.feeStructure === 'milestone', why: 'You chose fixed or milestone payment.' },
  { id: 'milestones', group: 'Money', label: 'List the milestones, one per line as "name - amount"', type: 'textarea', placeholder: 'Design - 20000\nDevelopment - 40000\nLaunch - 20000', when: (a) => a.feeStructure === 'milestone', why: 'You chose milestone payments. Milestones must add up to the total.' },
  { id: 'hourlyRate', group: 'Money', label: 'What is the hourly rate?', type: 'number', min: 0, when: (a) => a.feeStructure === 'hourly', why: 'You chose hourly billing.' },
  { id: 'hourCap', group: 'Money', label: 'Maximum hours before the client must approve more?', type: 'number', min: 0, when: (a) => a.feeStructure === 'hourly', why: 'Hourly work without a cap can surprise the client.', skippable: true },
  { id: 'advancePercent', group: 'Money', label: 'What % is paid in advance? (0 if none)', type: 'number', min: 0, max: 100, default: 30, when: (a) => a.feeStructure !== 'hourly', why: 'An advance reduces the risk of unpaid work.' },
  { id: 'paymentDays', group: 'Money', label: 'Within how many days must invoices be paid?', type: 'number', min: 0, default: 15, help: 'Common choices are 7, 15 or 30 days.' },
  { id: 'lateFee', group: 'Money', label: 'What happens if the client pays late?', type: 'select', options: [opt('interest', 'Interest on the overdue amount'), opt('none', 'Nothing (not specified)')], default: 'interest' },
  { id: 'lateRate', group: 'Money', label: 'What monthly interest rate for late payment (%)?', type: 'number', min: 0, default: 1.5, when: (a) => a.lateFee === 'interest', why: 'You chose to charge interest on late payments.' },
  { id: 'ipOwnership', group: 'Rights', label: 'Who owns the final work?', type: 'select', options: [opt('client_on_payment', 'Client, after full payment'), opt('freelancer_license', 'Freelancer keeps ownership and licenses it to the client'), opt('client_immediately', 'Client, immediately')], default: 'client_on_payment' },
  { id: 'portfolio', group: 'Rights', label: 'May the freelancer show the work in their portfolio?', type: 'select', options: [opt('yes', 'Yes'), opt('no', 'No')], default: 'yes', when: (a) => a.ipOwnership !== 'freelancer_license', why: 'The client will own the work, so the freelancer needs permission to show it.' },
  { id: 'confidential', group: 'Rights', label: 'Should the agreement include confidentiality?', type: 'select', options: [opt('yes', 'Yes'), opt('no', 'No')], default: 'yes' },
  { id: 'confYears', group: 'Rights', label: 'For how many years after the agreement should secrets stay protected?', type: 'number', min: 1, default: 3, when: (a) => a.confidential === 'yes', why: 'Confidentiality needs an end date to be enforceable.' },
  { id: 'earlyTermination', group: 'Ending', label: 'Can either side end the agreement early?', type: 'select', options: [opt('notice', 'Yes, with advance notice'), opt('breach', 'Only if the other side breaks the agreement'), opt('none', 'No early termination')], default: 'notice' },
  { id: 'noticeDays', group: 'Ending', label: 'How many days of notice are required?', type: 'number', min: 1, default: 14, when: (a) => a.earlyTermination === 'notice', why: 'You allow early termination, so a notice period prevents surprise exits.', skippable: true },
  { id: 'liabilityCap', group: 'Risk', label: 'Should the freelancer\'s liability be limited?', type: 'select', options: [opt('fees', 'Yes, capped at fees paid'), opt('none', 'No limit')], default: 'fees' },
  ...jurisdictionQs,
  ...disputeQs,
];

function check(a) {
  const w = [];
if (a.totalFee !== '' && a.totalFee != null && !(Number(a.totalFee) > 0)) w.push({ level: 'high', message: 'Total Fee cannot be 0 — enter an amount greater than 0.' });
const rev = a.revisions ?? a.revisionRounds;
if (rev !== '' && rev != null && !(Number(rev) >= 1)) w.push({ level: 'high', message: 'Revision Rounds must be at least 1.' });
    if (a.effectiveDate && a.deadline && a.deadline < a.effectiveDate) w.push({ level: 'high', message: 'The deadline is before the start date.' });
  if (a.advancePercent > 100) w.push({ level: 'high', message: 'Advance cannot be more than 100%.' });
  if (a.feeStructure === 'milestone' && a.milestones && a.totalFee) {
    const s = sumMilestones(a.milestones);
    if (s && s !== Number(a.totalFee)) w.push({ level: 'high', message: `Milestones add up to ${money(s, a.currency)} but the total fee is ${money(a.totalFee, a.currency)}.` });
  }
  if (a.paymentDays > 45) w.push({ level: 'medium', message: 'Payment terms longer than 45 days can be unfair to small suppliers (MSMED Act, 2006).' });
  if (a.lateFee === 'none') w.push({ level: 'medium', message: 'With no late-payment consequence, there is no incentive to pay on time.' });
  if (a.lateRate > 3) w.push({ level: 'medium', message: 'A very high monthly interest may be treated as a penalty by courts.' });
  if (a.earlyTermination === 'none') w.push({ level: 'medium', message: 'With no early termination, either side may be stuck in a failed project.' });
  if (a.ipOwnership === 'client_immediately') w.push({ level: 'medium', message: 'Ownership before payment leaves the freelancer exposed if the client never pays.' });
  return w;
}

function build(a) {
  const cur = a.currency || 'INR';
  const client = a.clientName || ph('client name');
  const fl = a.freelancerName || ph('freelancer name');
  const cl = [];
  cl.push(C('parties', 'Parties and Effective Date', 'parties', `This Freelance Services Agreement ("Agreement") is made on ${fmtDate(a.effectiveDate)} between ${client} ("Client") and ${fl} ("Freelancer").`));
  cl.push(C('scope', 'Scope of Work', 'scope', `The Freelancer shall provide the following services: ${a.scope || ph('scope')}.${a.scopeDetail ? ` Specific deliverables: ${a.scopeDetail}.` : ''} Work outside this scope requires a written change request and may be charged separately.`));
  cl.push(C('timeline', 'Timeline', 'term', a.projectType === 'ongoing'
    ? `This Agreement starts on ${fmtDate(a.effectiveDate)} and continues until ended under the Termination clause.`
    : `The Freelancer shall deliver the final work by ${a.deadline ? fmtDate(a.deadline) : ph('deadline')}. Delays caused by late feedback or materials from the Client extend the deadline by the same period.`));
  cl.push(C('revisions', 'Revisions', 'revisions', `The fee includes up to ${nw(Number(a.revisions ?? 2))} rounds of revisions. Additional revisions are charged at the Freelancer's then-current rate.`));
  let pay;
  if (a.feeStructure === 'hourly') {
    pay = `The Client shall pay the Freelancer ${money(a.hourlyRate, cur)} per hour for time spent on the services.${a.hourCap ? ` The Freelancer shall not exceed ${a.hourCap} hours without the Client's prior written approval.` : ''} The Freelancer shall invoice monthly with a log of hours.`;
  } else {
    pay = `The total fee is ${money(a.totalFee, cur)}.`;
    if (a.feeStructure === 'milestone') pay += ` The fee is payable in milestones: ${String(a.milestones || ph('milestones')).split(/\n/).map((s) => s.trim()).filter(Boolean).join('; ')}.`;
    if (Number(a.advancePercent) > 0) pay += ` An advance of ${a.advancePercent}% (${money((Number(a.totalFee || 0) * Number(a.advancePercent)) / 100, cur)}) is payable before work begins and is non-refundable for work already started.`;
  }
  pay += ` Invoices shall be paid within ${nw(Number(a.paymentDays ?? 15))} days of the invoice date. Fees are exclusive of GST and other applicable taxes, and the Client may deduct tax at source as required by law.`;
  if (a.lateFee === 'interest') pay += ` Overdue amounts shall carry simple interest at ${a.lateRate ?? 1.5}% per month from the due date until actual payment, and the Freelancer may pause work until overdue amounts are paid.`;
  cl.push(C('payment', 'Fees and Payment', 'payment', pay));
  const ipText = {
    client_on_payment: 'Ownership of the final deliverables transfers to the Client worldwide and in perpetuity upon receipt of full payment. The Freelancer keeps ownership of pre-existing tools, templates and know-how.',
    freelancer_license: 'The Freelancer retains ownership of the deliverables and grants the Client a worldwide, perpetual, non-exclusive licence to use them for its business, subject to full payment.',
    client_immediately: 'All rights in the deliverables belong to the Client from the moment of creation.',
  }[a.ipOwnership || 'client_on_payment'];
  cl.push(C('ip', 'Intellectual Property', 'ip', ipText + (a.ipOwnership !== 'freelancer_license' && a.portfolio === 'yes' ? ' The Freelancer may show the work in its portfolio unless it is confidential.' : '')));
  if (a.confidential === 'yes') cl.push(C('confidentiality', 'Confidentiality', 'confidentiality', `Each party shall keep the other's non-public information confidential and use it only for this Agreement. This does not apply to information that is public through no fault of the receiving party, already known to it, independently developed, or required to be disclosed by law. These obligations continue for ${nw(Number(a.confYears || 3))} years after the Agreement ends.`));
  const tmap = {
    notice: `Either party may terminate this Agreement by giving ${a.noticeDays ? nw(Number(a.noticeDays)) + ' days\'' : ph('notice period')} prior written notice. A party may terminate immediately if the other commits a material breach that is not remedied within fifteen (15) days of written notice. On termination, the Client shall pay for work completed and expenses incurred up to the termination date, and any advance shall be adjusted against that amount.`,
    breach: 'Either party may terminate this Agreement if the other commits a material breach that is not remedied within fifteen (15) days of written notice. On termination, the Client shall pay for work completed up to the termination date.',
    none: 'This Agreement ends when the work is delivered and paid for. Neither party may terminate it earlier except by mutual written agreement.',
  };
  cl.push(C('termination', 'Termination', 'termination', tmap[a.earlyTermination || 'notice']));
  cl.push(C('liability', 'Limitation of Liability', 'liability', a.liabilityCap === 'none'
    ? "The Freelancer is liable for all losses arising from the services."
    : "The Freelancer's total aggregate liability under this Agreement shall not exceed the fees paid or payable under it. Neither party is liable for indirect or consequential losses."));
  cl.push(C('contractor', 'Independent Contractor', 'general', 'The Freelancer is an independent contractor, not an employee. The Freelancer controls how the work is done and is responsible for its own taxes, equipment and insurance.'));
  cl.push(...disputeClauses(a));
  cl.push(C('entire', 'Entire Agreement and Amendments', 'general', 'This Agreement is the entire agreement between the parties on this subject. Any change must be in writing and signed by both parties.'));
  return cl;
}

export default {
  id: 'freelance', title: 'Freelance Agreement', icon: 'briefcase',
  description: 'For freelancers, developers, designers and the clients who hire them.',
  roles: ['Client', 'Freelancer'], partyFields: ['clientName', 'freelancerName'],
  questions, check, build,
};
