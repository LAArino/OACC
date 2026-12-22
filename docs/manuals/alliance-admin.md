<!-- SPDX-FileCopyrightText: 2026 Lluís Alfons Ariño -->
<!-- SPDX-License-Identifier: EUPL-1.2 -->

# Alliance administrator manual

For you if you are an **alliance administrator** (`alliance_admin`) of an OACC deployment: in Aurora, a person of the alliance office who looks after every university's data, the organizations, the administrators and the routine checks. It walks through the screens of the administration panel as they are in **release 0.14**. Setting up the deployment itself (legal documents, server, identity, seed files) is [Guide A](../onboarding/alliance.md) and the hosting operator's [Guide E](../onboarding/hosting-operator.md); this manual covers the work at the keyboard afterwards.

You can do everything a partner administrator does, for every organization. Those screens are described once, in the [partner administrator manual](partner-admin.md); [Part 1](#part-1-the-organization-modules) below says what differs for you. Part 2 covers the screens only you see.

> **Before you start**
>
> - You hold an alliance administrator account: either the first one, created by the hosting operator ([Guide A, step 6](../onboarding/alliance.md#6-bootstrap-the-first-alliance-admin)), or invited by another alliance administrator.
> - You have an authenticator app for the one-time codes.
> - Your alliance has at least **two** alliance administrators, so it never depends on one person (a go-live requirement).

The screenshots come from the development stack: simulated data for the University of Innsbruck, the real courses of the Aurora Virtual Campus 2026–27, and development test accounts.

## Contents

- [Part 1: the organization modules](#part-1-the-organization-modules)
  - [1. Sign in and choose an organization](#1-sign-in-and-choose-an-organization)
  - [2. Courses, CSV and sync history for a partner](#2-courses-csv-and-sync-history-for-a-partner)
  - [3. Integration settings: approving a partner's host](#3-integration-settings-approving-a-partners-host)
- [Part 2: alliance administration](#part-2-alliance-administration)
  - [4. Organizations: the list and a new organization](#4-organizations-the-list-and-a-new-organization)
  - [5. An organization's page](#5-an-organizations-page)
  - [6. Sign-in mode: OACC accounts or the university's login](#6-sign-in-mode-oacc-accounts-or-the-universitys-login)
  - [7. Administrators: remove, resend set-up e-mail](#7-administrators-remove-resend-set-up-e-mail)
  - [8. Invitations: invite, resend, revoke](#8-invitations-invite-resend-revoke)
  - [9. Network status](#9-network-status)
  - [10. Maintenance: jobs and runs](#10-maintenance-jobs-and-runs)
  - [11. Reviewing the dormancy and account clean-up dry runs](#11-reviewing-the-dormancy-and-account-clean-up-dry-runs)
  - [12. Competence frameworks: switching and reviewing](#12-competence-frameworks-switching-and-reviewing)
  - [13. Branding: what the office gives the operator](#13-branding-what-the-office-gives-the-operator)
  - [14. Routine and go-live](#14-routine-and-go-live)

## Part 1: the organization modules

### 1. Sign in and choose an organization

Sign in exactly as a partner administrator does ([partner manual, section 1](partner-admin.md#1-sign-in)): the alliance organization uses OACC accounts, so you choose **Sign in** and enter e-mail, password and the one-time code.

![Dashboard of an alliance administrator: Your account, the Organization list set to University of Iceland, the organization modules and the Alliance administration tiles](../images/manual-dashboard.png)

**What you see:** *Your account* (role *Alliance administrator*, *Signed in through* `local`), an **Organization** list, the organization modules (Courses, CSV upload, Sync history, Integration settings, Invitations) and, below, **Alliance administration**: *Network status*, *Organizations*, *Competence frameworks*, *Maintenance*.

**What to do:** choose the organization you want to work on. The choice is kept in the address (`?org=…`), so a bookmark or a link from another page opens the same organization; every module page has the same list at the top.

### 2. Courses, CSV and sync history for a partner

Everything in sections 3–10 and 12 of the [partner manual](partner-admin.md) applies, on the organization you chose:

- **Courses**, the wizard, images, offerings, status actions and completeness: [sections 3–8](partner-admin.md#3-your-courses-the-list). The alliance organization can publish courses of its own (for example the alliance-wide programmes).
- **CSV upload** on behalf of a partner: [section 9](partner-admin.md#9-csv-files-the-csv-upload-console). The rate limit (10 uploads per hour) counts per organization, yours included.
- **Sync history**: [section 10](partner-admin.md#10-sync-history-reading-what-happened). OACC sends no notification for data warnings, so look at the runs of each partner regularly, starting from the [network status](#9-network-status).
- **Overrides** on harvested courses: [section 12](partner-admin.md#12-harvested-courses-overrides). Use them for alliance attributes, competences, course types, instructors and instructions; ask the partner to fix the rest at the source.

### 3. Integration settings: approving a partner's host

The page is the same as in the [partner manual, section 11](partner-admin.md#11-oeapi-harvesting-the-integration-settings-page), with one card that only you can act on.

![Integration settings of the University of Innsbruck with the Host approval card showing the approved host](../images/manual-integration.png)

**What you see:** the **Host approval** card with the host of the partner's base URL and *Waiting for approval*, *Approved*, and the last approval.

**What to do**

1. Before approving, confirm with the partner, through a contact you already trust (not the e-mail that asked you), that the host belongs to them.
2. Choose **Approve host …** and confirm. Nothing is requested from a partner endpoint before this.
3. A later change of host clears the approval; changing only the path keeps it.

Then the partner (or you) can use *Test connection* and *Sync now*. Walkthrough: [Guide B, steps 6–8](../onboarding/partner-with-oeapi.md#6-approve-the-host).

## Part 2: alliance administration

### 4. Organizations: the list and a new organization

![Organizations list: filters, and per organization its slug, name, type, partner flag, parent, courses, sub-units, identity provider alias and state](../images/manual-organizations-list.png)

**What you see:** **New organization**, a link to *Network status*, filters (search by name, slug or SCHAC home organization; type; partner; state *Active*, *Deleted* or both) and a table per organization: slug, name, type, partner, parent organization, courses (*published of total*), sub-units, **identity provider alias** (*OACC accounts* when there is none) and state.

**What to do: add an organization**

1. Choose **New organization**.
2. Fill in the **slug** (2 to 40 lower-case letters, digits or hyphens, for example `uibk`): it is the permanent key and **cannot be changed later**; partner logos are also named after it ([section 12](#12-branding-what-the-office-gives-the-operator)).
3. Choose the type (*Institution* for a university, *Alliance* for the alliance itself; *Faculty*, *Department*, *Campus* or *Other* for a sub-unit with a parent organization) and tick **Partner of the alliance** for member universities.
4. Enter the English name and, with *Add a name in another language*, the university's own names.
5. Under *Identifiers and login*: the **SCHAC home organization** (the university's domain, checked against the federation metadata), the **Identity provider alias** (leave it **empty** unless the university's login is already connected, [section 6](#6-sign-in-mode-oacc-accounts-or-the-universitys-login)), Erasmus code and PIC only with verified values, and the **External id** for OEAPI partners (the `primaryCode` of the endpoint's root organization; the harvester then refuses an endpoint that answers as another university).
6. Under *Settings and contact*: country code, default time zone (used for offering dates), languages, contact e-mail, website.
7. Choose **Create organization**.

For a first bulk load the hosting operator can instead run the seed file ([Guide A, step 4](../onboarding/alliance.md#4-seed-the-organizations)); the fields are the same.

**If something goes wrong:** *Another organization already uses this slug*; *The chosen parent organization is not allowed* (sub-units belong to a partner institution).

### 5. An organization's page

Choose a slug in the list.

![Organization page of Rovira i Virgili University: links to the sections, the Details summary and the identity and hierarchy fields](../images/manual-organizations-detail.png)

**What you see:** the name, slug and state, and links to the page's sections:

| Section | What it holds |
|---|---|
| **Details** | Number of courses and sub-units, last change, and the same form as *New organization* (the slug is read-only); **Save changes** |
| **Administrators** | Who administers the organization ([section 7](#7-administrators-remove-resend-set-up-e-mail)) |
| **Invitations** | The invitation form and list for this organization ([section 8](#8-invitations-invite-resend-revoke)) |
| **Integration** | Links to its *Integration settings* and *Sync history* |
| **Courses** | A link to its course list |
| **Delete or restore** | **Delete organization** hides it (soft delete; it can be restored). The server refuses while the organization still has courses, sub-units, administrators, pending invitations or an enabled harvest, and lists them |

### 6. Sign-in mode: OACC accounts or the university's login

Each organization signs in **one** way, decided by its *Identity provider alias* [DL 22]. There is no mixed mode. Which mode suits a university, and both onboarding paths step by step: [sign-in paths](../onboarding/identity-paths.md).

![Identifiers and login: SCHAC home organization urv.cat and identity provider alias urv](../images/manual-organization-identifiers.png)

| Identity provider alias | Mode | Its administrators |
|---|---|---|
| Empty (*OACC accounts* in the list) | Local | Receive a set-up e-mail from the login service, choose a password of at least 12 characters and enrol an authenticator app; sign in with **Sign in** |
| Set (normally the slug) | Federated | Sign in through their university (SAML, eduGAIN), then a one-time code; choose their university under **Sign in through your university** |

**What to do**

- Keep the alias **empty** until the university's identity provider has been connected in the login service and tested by the hosting operator. The *Sign in through your university* list on the sign-in page shows only the universities whose identity provider is enabled.
- **From local to federated:** the operator enables the identity provider in the realm first; then you set the alias here and **Save changes**; then **Remove** each old administrator on the *Administrators* panel ([section 7](#7-administrators-remove-resend-set-up-e-mail)); then ask the hosting operator to delete their old login accounts in the login service (Remove keeps them, with the person's e-mail address); only then invite the administrators again. If you invite before the old account is gone, the person's first sign-in through the university fails with "User with email … already exists"; once the account is deleted they can sign in again from the same invitation link.
- **Federated back to local** (for example while a university's login is broken): clear the alias, save, and invite the administrators again.

**If something goes wrong:** an alias that names an identity provider the login service does not have enabled blocks every invitation of that organization ([section 8](#8-invitations-invite-resend-revoke)). In 0.14 the federated path has been verified against the development test identity provider and, for the SIR2 hub, with one real test sign-in (2026-10-28); no university's own identity provider is connected yet. Procedure for the operator: [Guide A, step 3](../onboarding/alliance.md#3-identity).

### 7. Administrators: remove, resend set-up e-mail

![Administrators panel of Rovira i Virgili University: one partner administrator signing in with University login (urv), account Active, last sign-in, and the Remove button](../images/manual-organization-administrators.png)

**What you see:** one row per account holding a role in the organization: name, e-mail, role, **Signs in with** (*OACC account*, or *University login (alias)*), **Account** (*Active*, *Disabled*, or *Set-up pending: set a password, set up a one-time code app*), **Last sign-in** and the actions.

**What to do**

- **Remove** an administrator who left or should no longer have access, and confirm. The role is taken away and their sessions end at once (an access token already issued stays valid for up to 5 minutes). The login account is kept, and deleted 12 months later once the account clean-up is enabled ([section 11](#11-reviewing-the-dormancy-and-account-clean-up-dry-runs)).
- **Resend set-up e-mail** appears only for an OACC account whose set-up is still pending (*Set-up pending*). The login service sends a new link to set the password and the second factor.
- Once a year, review every organization's panel with the partner's office and remove those who should not be there: recertification is manual in 0.14 ([administrator lifecycle](../onboarding/administrator-lifecycle.md#the-choices)).

**If something goes wrong**

- *You cannot remove yourself: ask another alliance administrator.*
- *The last alliance administrator cannot be removed: invite another one first.*
- Someone with a finished set-up lost their authenticator app or password: the panel offers no reset. The hosting operator resets the account's credentials in the login service's console (*Users* > the user > *Credentials*), as for the first alliance administrator in [Guide A, step 6](../onboarding/alliance.md#6-bootstrap-the-first-alliance-admin).

### 8. Invitations: invite, resend, revoke

Open **Invitations** from the dashboard (with the organization chosen) or the *Invitations* section of an organization's page; both work the same way.

**What to do: invite an administrator**

1. Choose the organization.
2. Under *Invite an administrator*, enter the **e-mail address** the person signs in with (for a federated organization: the address their university's login sends), choose the **role** (*Partner administrator*; *Alliance administrator* for a colleague of the alliance office, on the alliance organization) and how long the **link is valid** (7 days, 3 days or 1 day).
3. Choose **Send invitation**. OACC e-mails the personal link; for an organization with OACC accounts, the login service also sends the set-up e-mail.

One person administers one organization. Agree with each partner which onboarding guide applies (B, C or D).

**The list** shows each invitation with its status: *Pending*, *Accepted*, *Expired* or *Revoked*.

- **Revoke** stops a pending link at once.
- **Resend** replaces a lost, expired or revoked link with a new one; the old link stops working.
- **Refresh the list** reloads it.

**When the organization's identity provider is not enabled**

![Invitations page of Copenhagen Business School with the warning that its identity provider cbs is not enabled in the login service, a link to the organization's settings, and one revoked invitation](../images/manual-invitations-warning.png)

**What you see:** above the form, *This organization's identity provider "…" is not enabled in the login service, so its administrators cannot sign in. Invitations will be refused until the identity provider is enabled or the organization's identity provider alias is cleared.*

**What to do:** either ask the hosting operator to enable that identity provider, or follow **Open the organization's settings**, clear the *Identity provider alias* and save, so its administrators get OACC accounts. If you send anyway, OACC refuses: *The invitation was not sent: the organization's identity provider is not enabled in the login service …* (`oecp.invitation.idp_not_enabled`).

**If something goes wrong**

| Message | What to do |
|---|---|
| *The e-mail could not be sent, so nothing was saved.* | Try again later; if it persists, the operator checks the mail relay |
| *The login service did not answer.* | Try again in a few minutes |
| *The login service reported a conflict with an existing account.* | The address already has an account in the login service that OACC cannot reuse; the operator resolves it in the login service's console |
| The invitee reports *This invitation was issued for another account* | They signed in with another address or in the wrong mode: they sign out and sign in with the invited address |

### 9. Network status

![Network status: counters for Error, Warning, Not configured and OK, and one row per organization with health, channel, harvesting, host approval, last run and last success](../images/manual-network.png)

**What you see:** counters (*Error*, *Warning*, *Not configured*, *OK*) and one row per organization, **problems first**: health, channel, whether harvesting is enabled, whether the host is approved, the last run with its counters, the last success, courses (*published of total*), upcoming offerings, administrators, pending invitations and a link to the sync history (the last columns are to the right of the screenshot). **Refresh** reloads it; *As of* gives the time.

**What to do:** check it once a week.

- *Error* or *Warning*: open the organization's **Sync history** and the latest run ([partner manual, section 10](partner-admin.md#10-sync-history-reading-what-happened)), and agree a fix with the partner.
- *Not configured*: no channel has delivered anything yet; usually a partner still onboarding.
- **0 administrators** or old pending invitations: follow up with the partner.
- Watch the completeness warnings per partner before the alliance switches the publication rule to *enforce* ([Guide A, step 9](../onboarding/alliance.md#9-operate)).

### 10. Maintenance: jobs and runs

The worker runs six maintenance jobs every day. Open **Maintenance** from the dashboard.

![Maintenance page: the Dry run notice for dormancy and account clean-up, and one card per job with its description, schedule, latest run and Run now](../images/manual-maintenance.png)

**What you see**

- **Dry run:** whether *Dormancy* and *Account clean-up* still only report, read from their latest run, and the setting the hosting operator changes to enable each.
- **Jobs:** one card per job with what it does, its schedule (UTC), its latest run and **Run now**:

| Job | Schedule (UTC) | What it does |
|---|---|---|
| History partitions | 00:10 and at every worker start | Prepares the storage of harvested payloads and drops expired months |
| IdP metadata refresh | 04:15 and shortly after the worker starts | Refreshes partner identity providers' certificates from the federation |
| CSV upload retention | 04:30 | Deletes uploaded CSV files after 90 days |
| Retention | 04:45 | Deletes expired run errors, runs, audit entries, settled invitations and maintenance runs |
| Dormancy | 05:00 | Revokes administrators inactive for 180 days (dry run by default) |
| Account clean-up | 05:15 | Deletes login accounts of former administrators 12 months after their removal (dry run by default) |

- **Runs:** newest first, filtered by *Job* and *Show* (the latest 50 or 200): start, job, trigger (*Scheduled*, *Worker start*, *Run now*), status (*Succeeded*, *Failed*, *Skipped (already running)*, *Running*; a *Dry run* badge for jobs that only reported), duration, counters, error, and **Show details**.

**What to do**

- Once a week, check that the latest run of every job *Succeeded*.
- **Run now** queues one run, for example after the operator fixed a failing job. It appears in the runs once the worker starts it; if a run of that job is already waiting or running, the page says so and adds none. Every request is audited.
- **Show details** opens a run: who requested it, when it finished, the full error and everything the job recorded.

**If something goes wrong:** a *Failed* run, or a job with no recent run, goes to the hosting operator with the run's details; with alerting enabled the operator is notified too. Background: [Guide A, step 9, Maintenance jobs](../onboarding/alliance.md#9-operate).

### 11. Reviewing the dormancy and account clean-up dry runs

Both jobs remove access, so they run in **dry run** until the alliance decides otherwise; during the Aurora pilot the alliance reviews them quarterly [DL 26]. Choices and defaults: [administrator lifecycle](../onboarding/administrator-lifecycle.md).

![Runs filtered on Dormancy with the details of the latest run open: run id, requested by the worker, dry_run Yes, threshold_days 180, the dry-run notice and No administrator is listed by this run](../images/manual-maintenance-dormancy-run.png)

**What to do: dormancy**

1. Under *Runs*, set *Job* to **Dormancy**.
2. Choose **Show details** on the latest run.
3. Read the notice (*Dry run: nothing was changed …*) and the table of administrators who would be affected: account (`sub`), roles, organization, last activity, days inactive and the action (*Would be revoked*, or *Kept: last alliance administrator*). The counter *would revoke* gives their number.
4. Match each `sub` on the organization's *Administrators* panel and check with the partner whether the person still needs access. Someone who does only needs to sign in.
5. When the alliance agrees with the result, the hosting operator sets `OECP_DORMANCY_DRY_RUN=false` and recreates the worker. From then on dormant administrators lose their role and sessions, as with **Remove**; the last alliance administrator is always kept.

**What to do: account clean-up.** The same with *Job* set to **Account clean-up**: the table lists the accounts it would delete (*Would be deleted*, with when and how their roles were removed), and the details list the accounts kept with the reason. The switch is `OECP_ACCOUNT_CLEANUP_DRY_RUN=false`. Accounts removed directly in the login service's console leave no trace in OACC and are never acted on.

The first dormant administrators can appear 180 days after the upgrade that introduced the job at the earliest, so early runs list nobody (as in the screenshot).

### 12. Competence frameworks: switching and reviewing

A **competence framework** is a published list of competences with a fixed code for each, for example GreenComp (sustainability) or DigComp (digital skills). Partners tag their courses with the competences a course develops, and the portal can then offer a filter by competence and show the tags on course cards and course pages. It is not the same as a **course attribute**: attributes are the alliance's own flat lists (educational hub, SDGs…), defined in the alliance's seed file; a framework has areas and competences, a version and a licence, and is loaded from a file. The attribute `competence_framework` of the default attribute file only says which of the alliance's own frameworks a course follows; it has no terms and is unrelated to the tags described here.

**Who does what.** The hosting operator **loads** a framework, or a new version of one, with a command (`import-competence-framework`, [Guide E](../onboarding/hosting-operator.md#26-database-schema-and-seeds)); six European frameworks ship with the release (GreenComp, DigComp 3.0, ResearchComp, RM Comp, EntreComp and LifeComp), and the alliance can have a framework of its own loaded from a file, and **ESCO**, the European classification of skills, imported by the collections you choose (digital, green, research…) with the command `import-esco`. [Loading a competence framework](../guides/competence-frameworks.md) shows the three cases step by step. Nothing is loaded automatically. You, the alliance administrator, **switch** loaded frameworks on and off in the panel. Open **Competence frameworks** from the dashboard (*Alliance administration*); partner administrators do not see the page.

**What you see:** one card per loaded framework, with its version and import date, licence, source and number of terms (active, assignable, obsolete), for ESCO the collections and languages that are loaded, the **coverage**, the three switches and the display order, the attribution as the portal shows it, the report of the last import and the obsolete terms still in use. When no framework is loaded the page says so and names the operator's command.

![Competence frameworks page of an alliance administrator: the GreenComp card with version, licence, terms, coverage of 6 of 10 published courses, the three switches on, display order and attribution, and the DigComp card with all switches off](../images/manual-competence-frameworks.png)

**The switches**

| Switch | Effect on the public portal |
|---|---|
| **Enabled** | Partners can tag courses with the framework (the *Competences* step of the course form, the `competences` column of CSV). Without *Offered as filter* or *Shown as tag* the tags are stored but not visible to visitors. |
| **Offered as filter** | The catalogue gets a filter group for the framework, with the number of courses per area and per competence. Switching it on also switches *Enabled* on. |
| **Shown as tag** | Course cards show the course's tags of this framework (at most three, then "+n") and the course page shows all of them, each linking to the catalogue filtered by it. Switching it on also switches *Enabled* on. |

![Public course list filtered by the GreenComp area Acting for sustainability: the filter group with counts per area and competence, the active filter chip, course cards with their competence tags and, under the filters, the opened About the competence frameworks credit](../images/public-catalogue-competences.png)

Switching **Enabled** off switches both others off. Disabling does not delete anything: courses keep their tags, which are neither shown nor changed while the framework is off (a CSV upload does not remove them either) and reappear when you enable it again. One consequence for partners: while a framework is off, a CSV file whose `competences` column still names its terms is refused as a whole (`oecp.content.competence_framework_disabled`), so tell the partners before you switch off a framework they already use in their files. **Display order** is a whole number; lower numbers come first, and it is saved when you leave the field. Each change is saved at once and written to the audit log; the page repeats what was saved. A change reaches the public portal **within about five minutes**.

**ESCO.** It has thousands of skills, so nobody sees them as a list: partners find them with a search box in the course form, and the portal's filter shows the twenty most used by the courses in the results and a search box for the rest. Two of its collections repeat other frameworks: `digcomp` has the competences of DigComp (version 2) and `research` covers much of ResearchComp. When ESCO is enabled with one of them and that framework is enabled too, both cards show a **warning**, because visitors would see similar options twice. Decide which one the alliance uses and switch the other off, or ask the operator to load ESCO without that collection. The warning blocks nothing.

**Coverage and when to offer the filter.** *Coverage* is the number of published courses tagged with at least one term of the framework out of all published courses, and the percentage. There is no automatic threshold: you decide when to switch *Offered as filter* on. A filter with few tagged courses misleads visitors, because it silently leaves out the untagged courses; wait until the courses that matter are tagged, and keep the filter off, or the framework as tags only, until then.

**Obsolete terms.** When a new version of a framework no longer has a term, the term becomes *obsolete*. Courses that have it keep it (it still shows on the course, marked as no longer current), but it is no longer offered as a filter and cannot be added to other courses. The card shows the report of the last import (terms created, updated, unchanged, made obsolete, brought back, with the replacement the new version names, if any) and the list **Obsolete terms still in use**: for each term the number of courses and the first of them, by organization and code. Nothing is replaced automatically, because a replacement changes the course of a partner: ask each partner to open the course and tag it with the current competence (for a harvested organization this is an override of its own, [partner manual, section 12](partner-admin.md#12-harvested-courses-overrides)).

**A newer version in the release.** When the release you run ships a newer version of a loaded framework than the one in the database, the card shows *Version … available*. Nothing changes until the operator imports it. Ask the operator to do so when you are ready to review the courses with terms that the new version retires: the operator first reads a trial run (`--dry-run`) that lists them, and the import is refused if courses would be left with an obsolete term unless the operator confirms it.

**Attribution is a condition of the licence.** The portal shows the credit and licence of every framework that is offered as a filter or shown as a tag, next to the filters (*About the competence frameworks*) and on the course pages that show its tags; the card shows it as the portal does. The licences of the frameworks that ship with the release (CC BY 4.0) and the terms of ESCO require it. If the alliance redesigns the portal or its filters, the attribution must stay visible.

**Suggested rollout**

1. The operator loads the framework (a trial run first) and tells you.
2. Enable it **without** the filter or the tag. Partners now see the *Competences* step and the CSV column.
3. Ask the partners to tag their courses, with a short note on which framework and why.
4. Watch the coverage.
5. When enough of the courses that matter are tagged, switch **Shown as tag** and **Offered as filter** on.

**If something goes wrong:** a framework you expect is missing, or a page that says *No competence framework is loaded yet*, is the operator's to fix. A save that fails leaves the switches as they were.

### 13. Branding: what the office gives the operator

The portal shows the alliance's own pictures, which the alliance (and each partner, for its logo) holds the rights to. They are not uploaded in the panel: the office delivers the files to the hosting operator, who places them in the server's branding directory and sets the variables. Nothing of this goes into the code repository.

| Picture | What the office provides | Variable set by the operator |
|---|---|---|
| Home page header | A photograph or illustration, 3:1 (about 1800 × 600), under 400 KB, and whether it is decorative or needs a description | `OECP_HERO_IMAGE`, `OECP_HERO_IMAGE_ALT` |
| Course list header (optional) | A second image, 12:5 (about 1800 × 750) | `OECP_HERO_IMAGE_COURSES`, `…_ALT` |
| Site logo | SVG, or PNG with a transparent background, about 4:1; its text alternative is the alliance name | `OECP_LOGO_IMAGE` |
| Partner logos | One per university, named `partner-<slug>.svg` (or `.png`, `.webp`) after the organization's slug, about 4:1 to 1:1, under 50 KB | None: a new logo shows within a minute |
| Favicon (optional) | A square SVG (or PNG, ICO) | `OECP_FAVICON_IMAGE` |

Clear the rights first (for Aurora: the alliance's own images and the Aurora logo with the Foundation's permission [DL 25]), use lower-case file names, and give a changed picture a new file name (browsers keep the old one for up to a day). Exact rules: [branding README](../../deploy/compose/branding/README.md). How the result looks: [public home page](../images/public-home.png).

### 14. Routine and go-live

**Weekly**

- [ ] [Network status](#9-network-status): no *Error* or *Warning* left unexplained; open the sync history of every partner with warnings.
- [ ] [Maintenance](#10-maintenance-jobs-and-runs): the latest run of every job *Succeeded*.
- [ ] [Invitations](#8-invitations-invite-resend-revoke): pending invitations followed up, expired ones resent or dropped.
- [ ] [Competence frameworks](#12-competence-frameworks-switching-and-reviewing) (once frameworks are in use): the coverage of each, the obsolete terms still in use, and whether the release ships a newer version.

**Quarterly** (Aurora pilot): review the dormancy and account clean-up dry runs ([section 11](#11-reviewing-the-dormancy-and-account-clean-up-dry-runs)).

**Yearly:** review every organization's *Administrators* panel with the partners ([section 7](#7-administrators-remove-resend-set-up-e-mail)).

**Before the portal opens to the public**, work through the [go-live checklist of Guide A](../onboarding/alliance.md#go-live-checklist) with the hosting operator: among other items, at least two alliance administrators, every partner with an accepted administrator and a chosen channel and sign-in mode, the dormancy and clean-up dry runs reviewed and decided, and the publication rule decided.
