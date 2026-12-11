# Gestão de agência — Hadar e Insider

## Navy rollout to both instances — 9 December 2026

The user now authorizes the Navy App identity on Insider as well as Hadar. This supersedes the earlier Hadar-only branding restrictions below. Apply the existing official Navy identity, dashboard and light/dark themes to both, with light as the default. The tenant identifier, database, users, permissions, material routing, trial and integrations remain instance-specific. Presentation is distinct from business capabilities; the Hadar-only quick service registration is not enabled on Insider by a visual change.

The primary application addresses are `https://hadar.navyapp.com.br` and `https://insider.navyapp.com.br`. Preserve legacy API, webhook, callback and file endpoints during migration; ordinary pages move to the corresponding new address. Email and legal operator details remain unchanged.

The existing agency management app has separate Hadar and Insider instances. Each keeps its own branding, integrations and data. The client material form described below is intended for both instances; publishing is authorized, but activation must be verified separately for each tenant.

## Navy workspace — both instances (11 December 2026)

Visão geral opens with a phrase that rotates daily on São Paulo time. The weekly progress shows how many tasks due in the current Monday–Sunday week are complete, overall and by delivery type. Cancelled tasks are excluded. The eight-week trend counts tasks by their actual completion date, including the current week. Today's agenda lists open tasks due today. Operação, Financeiro and Comercial expand in place, with Financeiro subject to the existing permissions. These workspace views use the shared Navy interface on Hadar and Insider.

Chat da equipe brings together Todos da equipe, internal client channels and private conversations. Administrators can open Atividade da equipe and filter recent task creation, comment, transfer and attachment events by person. Activity shows the event type, person, task and time. Private messages are visible only to the conversation participants.

Calendário organizes each week by day and assignee. Users can switch between delivery and publication dates, and users with task editing permission can change or clear the selected date. Selecting a client shows the existing weekly comparison of contracted, scheduled and completed work by delivery type.

Publicações → Prévia do feed → Planejamento stores static artwork and Reel covers for each client. An optional planned date puts the artwork in its month, while undated items appear in every month. The uploads are preview-sized images. They need the existing Publicações permission and no Meta account. Publicações do Navy displays the previous feed from Navy posts, with the existing post details.

Hadar's Minha semana shows completed tasks attributed to their assignees and transfers recorded by the person who performed them. The weekly task opens Friday and is due at 17:00 in São Paulo. The dashboard report defaults to the previous week and is visible to administrators. Configurações → Travamento do aplicativo controls whether an overdue response blocks work. The lock also applies to administrators, who can still reach its setting during an interruption. A written submission completes the task and releases the week. These changes apply only to the Hadar instance.

Each member justifies every open task assigned to them with a due date through Friday, including older open work. A review submitted late also includes tasks completed after the Friday cutoff. The review saves the task title, client, due date and explanation together so administrators can read the submitted record in the weekly report. Historical reviews written before this change remain readable.

## Session continuity — both instances (10 December 2026)

Signing out ends only the current browser session. Publication checks also clean up only their own sessions. A temporary Auth, network or database failure must remain a retryable availability error, rather than causing automatic logout. A profile 401 is checked with Auth and retried with current cookies before ending a confirmed invalid session; an older request cannot sign out a newer login. Renewed cookies and private cache headers must survive middleware redirects. API permissions continue to use the verified Auth account and the current database role; token lifetimes and session security settings are not relaxed.

## Client review, identity and documents — both instances (9 December 2026)

In Clientes → Tráfego e relacionamento, users with client editing permission can select individual clients or all clients shown by the current search, then confirm a review status for the selection. Changing the search clears the selection. A batch accepts up to 500 clients. Applying a status records today's review date; Reiniciar conferência returns the selected clients to Não informado and clears their review date. Observations, channels, payment information, attachments and existing review history remain intact. The batch is atomic: if any selected client's operations version has changed or the client is no longer active, none of the changes apply; reload the table and select again.

The wide tracking table scrolls inside its own region. Its synchronized horizontal scrollbar and left/right arrow controls sit below the table, so columns remain reachable while rows scroll. Clicking a client name opens the existing client details instead of editing the name inline. Client avatars in the client list and detail header provide a shortcut to Identidade Visual.

Logo upload, replacement and removal stay on the current detail tab and show local progress, success or error feedback. The browser prepares supported images before upload: originals may be up to 8 MB, with a prepared payload of at most 2 MB; SVG and HEIC originals must be at most 2 MB. Large raster images are resized to at most 1600 pixels on their longest edge and converted when needed. A successful upload returns a versioned logo URL and updates the open client's avatar and list entry locally without reloading the whole client list. Existing client editing permissions still govern changes.

Arquivos e documentos offers Baixar for stored uploads. Recognized Google Drive file links use the provider's direct download route; Google Docs, Sheets and Slides links export PDF, XLSX and PPTX respectively. Other supported external links offer Abrir original. Provider sign-in and file permissions continue to apply; the app does not bypass them or fetch arbitrary external links with server credentials. These workflow improvements extend the existing Navy interface on both instances without changing their identities, data isolation or permissions.

## Service contracts — Navy only (9 December 2026)

The sidebar group above Pipeline, Clients and Services is called Comercial. Services opens with a per-service view: category, customers, monthly forecast, contract duration and dates. Existing recurring and one-off workflows remain available. Categories may be entered freely; existing records have a display suggestion derived from their service name or advertising channels until explicitly categorized.

The quick contract form accepts a customer name, monthly fee, number of months, service category and a start date defaulting to today. It reuses a uniquely matching existing customer and saves a new customer and contract atomically otherwise. It does not initiate onboarding, emit Asaas charges or run client automations. It requires edit permissions for services, clients and finance. Request identifiers prevent a repeated quick submission from creating another contract.

The monthly view is a forecast of contracted fees, not confirmed revenue. Quick registrations have an explicit fixed term and contribute exactly N full monthly fees starting in their start month; there is no daily proration. Legacy recurring contracts retain their renewal behavior and remain in the forecast until explicitly ended; contractMonths alone never expires them. The regular edit form allows a fixed end to be enabled or disabled. Calendar end dates clamp to the last valid day of short months. Confirmed Asaas receipts remain separate because client-level charges cannot be attributed to a particular service without an explicit allocation. Monetary sums use integer cents. Insider is not deployed in this release.

## Client material submissions — both instances (10 December 2026)

Clients use a private, per-client link without creating an account. They identify what the marketing team should do, indicate whether editing is needed, and attach original photos, videos or other files in any format, including MOV, PDF, documents and ZIP. Each submission accepts up to ten nonempty files, at most 1 GiB per file (including known images) and 2 GiB total; the form labels these limits as 1 GB and 2 GB. Uploads use 8 MiB chunks. Original bytes and the sanitized original filename are preserved without transcoding. Other formats are private binary attachments for the team to download without previewing or executing their content. The task belongs to the client identified by the link. Insider assigns editing requests to Guilherme Vinhal and ready material to Daniela Máximo. Hadar assigns every form request to Alexandre, regardless of editing choice. These rules remain tenant-specific.

Downloads above 200 MiB first check authentication and task access, then redirect to a scoped storage URL valid for one hour, avoiding application/Vercel transfer time limits. The original filename is carried in the signed read ticket; storage forces attachment download with sandbox and nosniff headers. The existing 5 GiB per-tenant quotas, 10 GiB combined quota and 10 GiB disk reserve remain unchanged.


Gabriel is the administrator who creates, copies and deactivates these links in the existing client detail view. Task access continues to follow the existing team permissions. The form creates requests, not social publications.

The supplied Insider PNG is the authoritative logo and its blue is #0074B1. Preserve the app's established typography, components and layout. The provided form screenshots pin the form structure: blue background, white form, company, observations, editing choice, files, submit. No general redesign is requested.

Success means new Monday rows import once, existing tasks remain intact, a client can send material on desktop or phone, and each successful submission creates exactly one correctly assigned task with downloadable original attachments.

## Recurring task continuity and creation (9 December 2026)

Cancelling a single weekly or monthly occurrence preserves that task's history and does not stop future scheduled occurrences. The series is controlled by its own Pause/Resume flag and optional end date. Completion-based series still wait for a completed task; a cancelled task does not count as completion. The worker keeps its stable per-occurrence deduplication keys and assigned users.

The Recorrências page offers Nova tarefa recorrente to users with task creation permissions. It lazily loads the existing task form and small user/client selectors on demand. The form starts with recurrence enabled, the first due date set to today and a weekly schedule on that weekday; all schedule fields can be changed. Recurrence is required in this entry point. The existing task+workflow transaction is reused, and the list refreshes after creation. Other task creation entry points keep their existing defaults.

## Meu Trabalho — both instances

Personal tasks are grouped by deadline in collapsible sections: overdue, today, the rest of this Monday–Sunday week, next week, later, and no deadline. Each pending task belongs to one section only. Completed tasks keep their existing organization by client. Client filtering, sorting, task actions, notifications and permissions remain available.

Show a readable category above each task title and in its details, including original Monday categories such as Criação, Demanda dos clientes and Adm. financeiro. Preserve the original template type and import metadata. Allow the category to be selected during creation and editing. The reference screenshots pin this grouping behavior; each instance keeps its established visual identity.


## Navy App — Hadar instance only (8 December 2026)

The confirmed product name is **Navy App**, using the user's authoritative brandbook and SVG assets from `Desktop/Navy app/Brand`. This replaces the Hadar product identity only. Insider keeps its current logo, blue palette and existing screens; no Insider deployment is authorized in this branding release. The existing instance identifier remains `hadar` to preserve integration and data isolation.

Use the official sailboat mark and monoline wordmark, violet #6C3CF5, night #1B1040, abyss #0E0820, lilac #A98BFF, mist #EEE8FF and paper #F7F5FB. The sidebar is dark and the working canvas has both light and dark modes. Outfit is for headings, Inter for operational text. Theme selection is stored per browser in `navy-theme`. Light is the default even when the operating system uses dark mode; an explicit saved choice takes precedence. This is not a security or account setting.

Page and list loading uses a small Navy indicator inside the section being loaded. It never covers navigation, traps focus or inserts an artificial delay. Full-screen branding is limited to initial authentication and signing in. The user reported that the full-screen data loader hid usable content while financial reconciliation was pending, so the Hadar dashboard now fetches operation and finance independently. Keep the Asaas reconciliation, webhook and manual synchronization functioning; show a local financial waiting/error state, retain already loaded values during refresh and allow navigation throughout. Respect reduced motion and never invent progress percentages.

Names shown in login, navigation, metadata, assistant and related product copy use Navy. HADAR MARKETING COMPANY LTDA remains the legal operator; CNPJ, contact addresses, domains, OAuth registration, permissions, integrations and existing business records are not renamed. The privacy text identifies Navy as formerly Hadar Gestão so existing Meta connections remain recognizable.

The user requested a fuller application of the brandbook after finding the first release too close to a color change. The Hadar dashboard now prioritizes operational deliveries and renewals, then financial results and billing, then commercial reporting. Reuse the existing data, date filters, Asaas synchronization and task details. The operational shell, tabs, status dots, table spacing, panel shapes and modals should follow the supplied interface example. Keep all actions and permission boundaries; use the existing compact workflows rather than adding decorative charts or new dependencies. This refinement is Hadar only; Insider keeps its previous layout as well as its identity.
