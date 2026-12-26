# Assumptions

What I took to be true about a busy Indian OPD when I built [Clinic Slip](https://clinic-slip.vercel.app), and what each one changed in the product.

## The doctor and the visit

**1. The user is a general physician in a private OPD.**
They write by hand or dictate, and they pick their own tools.
In a [Mumbai study](https://doi.org/10.1136/bmjgh-2022-009657) that sent actors as patients, private doctors gave them 4.4 minutes and public hospitals 2.4.

**2. What the doctor needs is the prescription, not a clinical note.**
It's the only thing that leaves the room, and the chemist, the patient and the next doctor all read it.

**3. It has to be ready when the doctor stops talking.**
In a [trial at two Indian hospitals](https://arxiv.org/abs/2612.13360), 7 of the 15 doctors interviewed had stopped using the scribe and 5 had cut back.
Waiting with the patient sitting there was one of the complaints.

**4. Doctors say the plan aloud, but don't narrate the examination.**
So speaking fills the medicines, tests, advice and return date, and typing or one tap adds the rest on the same page.

## What it must never get wrong

**5. A blank is safer than a guess.**
If a strength, a time or a number of days wasn't said, the page is built to leave a gap.
If it can't fully understand an order, it's built to print the doctor's own words.

**6. A medicine, a dose or a person must never be wrong without a sign on the page.**
Two speech services listen, and the page asks when they disagree.
It also asks when one brand name is sold as two different medicines.

**7. Doctors stop reading warnings that come too often.**
At [one US hospital](https://pubmed.ncbi.nlm.nih.gov/32337561/), they overrode 96% of high-priority drug interaction alerts.
So only five medicine problems can stop a print:

- a stated allergy
- a name that means two medicines
- a strength or dose that can't be right
- a weekly medicine ordered daily
- a child's dose with no weight or syrup strength

## What to leave out, and what brings a doctor back

**8. It writes down decisions and never makes them.**
I left out diagnosis and medicine suggestions, SOAP notes, billing and full patient records.

**9. Patients need the plan in their own language.**
At [one public hospital in India](https://pmc.ncbi.nlm.nih.gov/articles/PMC12236393/), only 40% of patients and caregivers clearly understood how often to take the medicines.
The Hindi and Tamil lines come from fixed phrases, not free translation.

**10. Repeat visits are what bring a doctor back.**
"Same medicines, Telma 80, one month" writes the whole prescription and marks the change.

## Limits of this demo

- Two people in one visit is the weakest part, so one page per patient is safest.
- Tamil speech is experimental.
- No doctor has checked the dose limits yet.
- Sound, words and photos go to outside services, and a hospital would need its own setup.

[How we tested it](https://clinic-slip.vercel.app/tested) lists every case, with the failures first.
