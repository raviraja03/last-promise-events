# LAST PROMISE EVENTS --- PRODUCT REQUIREMENTS DOCUMENT

**Version:** 2.0 \| **Date:** 17 December 2026 \| **Status:**
Development baseline\
**Platforms:** Customer Web, Android, iOS, Admin Web\
**Launch:** Jaipur, Rajasthan \| **Business model:** Owned events +
managed events + later third-party marketplace

## 1. Vision and business goals

Last Promise Events is a Jaipur-first event management and
social-experiences company supported by a multi-platform product.
Customers discover and book experiences or request professionally
managed private, corporate and brand events. Internal teams operate
sales, event delivery, finance, content, support and access through an
admin application. Later releases add organizer/vendor self-service,
community and AI-assisted experiences.

Goals: - Build a trusted, curated local event destination and repeatable
owned event formats. - Generate and convert private, corporate, social
and brand event enquiries. - Enable secure discovery, booking, payment,
ticketing and check-in. - Operate leads, proposals, event execution,
budgets and customer service centrally. - Build organizer, venue and
vendor relationships for future expansion. - Measure acquisition,
conversion, event profitability, attendance and retention. - Launch in
Jaipur; design for multi-city expansion.

## 2. Personas

Attendee/customer; private-event customer; corporate/brand client; sales
executive/manager; event manager/operations; finance team;
support/moderation team; check-in staff; platform admin; third-party
organizer (R2); vendor/venue partner (R2).

## 3. Applications and platforms

1.  **Customer Web:** Next.js responsive, SEO-first website and
    authenticated customer area.
2.  **Android & iOS:** Shared React Native/Expo customer app with native
    push, deep links, secure storage and ticket wallet.
3.  **Admin Web:** Separate protected Next.js application for internal
    operations, finance, CMS, support, reporting and RBAC.
4.  **Future portals:** Organizer/vendor responsive web portals in R2.
    No separate native admin app in R1.

## 4. Four-release roadmap

  ---------------------------------------------------------------------------------
  Release                 Outcome                 Scope
  ----------------------- ----------------------- ---------------------------------
  R1 --- Launch           Jaipur customer and     Customer web + Android/iOS; auth;
  foundation              internal operations     event catalogue; owned-event
                          launch                  booking/ticket/payment; service
                                                  enquiries/CRM; basic event
                                                  operations; admin; RBAC; CMS;
                                                  notifications; reports/audit
                                                  foundations

  R2 --- Partner          Third-party supply and  Organizer onboarding/portal,
  ecosystem               scale                   vendor/venue partner workflows,
                                                  quotes, assignments, commissions,
                                                  settlements, referrals,
                                                  waitlists, corporate portal

  R3 --- Social community Repeat social           Interest communities, event
                          relationships           groups, opt-in attendee
                                                  networking,
                                                  friendship/singles/speed-dating
                                                  formats, controlled messaging,
                                                  membership, loyalty, advanced
                                                  moderation

  R4 --- Intelligence and Smarter discovery and   AI event
  scale                   multi-city operations   concierge/planner/marketing
                                                  assistant, personalization,
                                                  advanced analytics, sponsor
                                                  reporting, multi-city
                                                  configuration, demand insights,
                                                  carefully governed smart pricing
  ---------------------------------------------------------------------------------

Only R1 is authorized for initial implementation. Future features are
backlog/architecture considerations, not R1 commitments.

## 5. Master module catalogue

### 5.1 Customer web and mobile

  ----------------------------------------------------------------------------------------
  ID                Module                Features                       Release
  ----------------- --------------------- ------------------------------ -----------------
  CUS-01            Home                  Hero, featured events,         R1
                                          categories, curated            
                                          collections, service CTAs,     
                                          testimonials                   

  CUS-02            Authentication        Signup/login, email/phone OTP, R1
                                          password recovery, optional    
                                          social login, logout           

  CUS-03            Profile & Consent     Personal details, verified     R1
                                          contacts, city, interests,     
                                          preferences, consent controls  

  CUS-04            Event Discovery       Browse, search,                R1
                                          category/date/price/location   
                                          filters, sorting               

  CUS-05            Event Details         Description, schedule,         R1
                                          venue/map, host, gallery,      
                                          inclusions, eligibility,       
                                          accessibility, policies,       
                                          availability                   

  CUS-06            Checkout              Ticket/quantity selection,     R1
                                          attendee data, transparent     
                                          fees/taxes, payment            
                                          initiation/result              

  CUS-07            Booking History       Upcoming, completed,           R1
                                          cancelled, refunded orders and 
                                          details                        

  CUS-08            Ticket Wallet         Unique QR ticket,              R1
                                          download/share, attendee-wise  
                                          tickets                        

  CUS-09            Wishlist              Save events                    R2

  CUS-10            Reviews               Verified feedback, ratings,    R1 basic
                                          moderation                     

  CUS-11            Notifications         Booking, payment, ticket,      R1
                                          reminder, event-change,        
                                          cancellation, refund           

  CUS-12            Support               FAQs, contact support,         R1
                                          complaints and status          

  CUS-13            Cancellation/Refund   Policy display, request and    R1
                                          status tracking                

  CUS-14            Deep Links/Sharing    Share event, open app to       R1
                                          event/booking/ticket           

  CUS-15            Accessibility         Accessibility,                 R1
                                          dietary/accommodation notes    
                                          where supported                

  CUS-16            Recommendations       Interest/behaviour-based       R4
                                          suggestions                    

  CUS-17            AI Concierge          Natural-language discovery by  R4
                                          mood, date, budget, group and  
                                          interest                       
  ----------------------------------------------------------------------------------------

### 5.2 Event catalogue and lifecycle

  ------------------------------------------------------------------------
  ID                Module            Features           Release
  ----------------- ----------------- ------------------ -----------------
  EVT-01            Event Creation    Internal           R1
                                      create/edit,       
                                      draft, duplicate,  
                                      preview, archive   

  EVT-02            Taxonomy          Categories, tags,  R1
                                      formats,           
                                      eligibility labels 

  EVT-03            Scheduling        Start/end,         R1
                                      timezone,          
                                      sessions;          
                                      recurrence         
                                      foundation         

  EVT-04            Venue Management  Address,           R1
                                      coordinates/map,   
                                      capacity,          
                                      facilities,        
                                      accessibility      

  EVT-05            Event Packages    Service packages   R1
                                      and inclusions     

  EVT-06            Ticket Types      General, VIP,      R1
                                      early bird, group, 
                                      complimentary      

  EVT-07            Inventory         Capacity, limits,  R1
                                      availability,      
                                      temporary holds,   
                                      sold-out           

  EVT-08            Publication       Draft, review,     R1
                    Workflow          published,         
                                      postponed,         
                                      cancelled,         
                                      completed          

  EVT-09            Media             Images, gallery,   R1
                                      video links and    
                                      moderation         

  EVT-10            Guest/RSVP        Invite list, RSVP, R1 basic
                                      guest import,      
                                      attendance list    

  EVT-11            Execution         Tasks, owners, due R1 basic
                    Workspace         dates, run sheet,  
                                      status             

  EVT-12            Event Budget      Estimated,         R1 basic
                                      committed, actual, 
                                      paid, pending      
                                      costs              

  EVT-13            Post-event        Attendance,        R1 basic
                    Closure           feedback, issue    
                                      log and closure    

  EVT-14            Waitlist          Queue, priority    R2
                                      and release        
                                      invitations        

  EVT-15            Recurrence        Recurrence rules   R2
                    Automation        and scheduled      
                                      publication        

  EVT-16            Multi-city        City-specific      R4
                    Operations        ownership and      
                                      configuration      
  ------------------------------------------------------------------------

### 5.3 Booking, ticketing and payments

  -----------------------------------------------------------------------
  ID                Module            Features          Release
  ----------------- ----------------- ----------------- -----------------
  BKG-01            Orders            Order, line       R1
                                      items, lifecycle  
                                      and history       

  BKG-02            Inventory         Atomic holds,     R1
                    Reservation       expiry/release,   
                                      oversell          
                                      prevention        

  BKG-03            Payment Gateway   Razorpay          R1
                                      proposed;         
                                      server-side order 
                                      creation          

  BKG-04            Webhooks          Signature         R1
                                      verification,     
                                      idempotency,      
                                      retries,          
                                      reconciliation    

  BKG-05            Ticket Issuance   Opaque unique IDs R1
                                      and QR generation 

  BKG-06            Ticket Validation Single-use scan,  R1
                                      manual lookup,    
                                      duplicate         
                                      prevention, audit 

  BKG-07            Refunds           Full/partial      R1
                                      request,          
                                      approval, gateway 
                                      status and        
                                      reconciliation    

  BKG-08            Coupons           Code, validity,   R1 basic
                                      eligibility,      
                                      limits, discount  
                                      and redemption    

  BKG-09            Group Booking     Shared order and  R2
                                      multiple          
                                      attendees         

  BKG-10            Referral Rewards  Attribution,      R2
                                      reward ledger,    
                                      abuse controls    

  BKG-11            Organizer Payouts Commission,       R2
                                      statements,       
                                      payouts           

  BKG-12            Membership Wallet Benefits,         R3
                                      credits,          
                                      redemption        

  BKG-13            Loyalty Points    Earn, redeem,     R3
                                      expire, reverse   

  BKG-14            Smart Pricing     Governed          R4
                                      demand-based      
                                      pricing           
  -----------------------------------------------------------------------

### 5.4 Managed event services and operations

  ---------------------------------------------------------------------------
  ID                Module                Features          Release
  ----------------- --------------------- ----------------- -----------------
  OPS-01            Service Catalogue     Corporate,        R1
                                          private, social,  
                                          entertainment,    
                                          brand activation, 
                                          production        

  OPS-02            Enquiry Form          Occasion, date,   R1
                                          city, venue,      
                                          guest count,      
                                          budget,           
                                          requirements,     
                                          contact, consent  

  OPS-03            Client Workspace      Client brief,     R1
                                          history, owner    

  OPS-04            Proposal/Quotation    Scope,            R1
                                          deliverables,     
                                          line items,       
                                          assumptions,      
                                          exclusions,       
                                          taxes,            
                                          milestones,       
                                          validity          

  OPS-05            Proposal Approval     Accept/reject,    R1
                                          revisions,        
                                          evidence          

  OPS-06            Contracts/Documents   Agreements,       R1 basic
                                          version/status,   
                                          attachments       

  OPS-07            Event Project         Tasks, owners,    R1
                                          dependencies, due 
                                          dates             

  OPS-08            Run of Show           Event-day         R1
                                          timeline,         
                                          checkpoints,      
                                          escalation        

  OPS-09            Budget/Expenses       Estimated,        R1
                                          committed,        
                                          actual, paid,     
                                          outstanding,      
                                          margin            

  OPS-10            Vendor Assignment     Internal vendor   R1 basic
                                          records and event 
                                          assignment        

  OPS-11            Incident Log          Severity, owner,  R1
                                          resolution,       
                                          evidence          

  OPS-12            Post-event Closure    Settlement        R1
                                          checklist,        
                                          feedback, report, 
                                          archive           

  OPS-13            Corporate Portal      Briefs,           R2
                                          approvals,        
                                          documents and     
                                          reports           
  ---------------------------------------------------------------------------

### 5.5 Social experiences and community

  -------------------------------------------------------------------------
  ID                Module              Features          Release
  ----------------- ------------------- ----------------- -----------------
  SOC-01            Curated Formats     Friendship,       R1 as event
                                        hobby, food,      categories
                                        music, sports,    
                                        workshops, group  
                                        outings           

  SOC-02            Singles Mixers      Host-led events   R3
                                        and eligibility   
                                        rules             

  SOC-03            Speed Dating        Slots, rotation,  R3
                                        consent and host  
                                        workflow          

  SOC-04            Interest            Interest profiles R3
                    Communities         and moderated     
                                        groups            

  SOC-05            Event Groups        Event-specific    R3
                                        opt-in groups     

  SOC-06            Attendee Networking Mutual/opt-in     R3
                                        connection and    
                                        privacy           

  SOC-07            Messaging           Controlled,       R3
                                        reportable        
                                        communication     

  SOC-08            User Matching       Interest-based    R3
                                        suggestions; no   
                                        sensitive-trait   
                                        inference         

  SOC-09            Safety/Moderation   Report, block,    R1 foundation; R3
                                        moderation queue, expanded
                                        escalation,       
                                        incident handling 

  SOC-10            Community           Benefits and      R3
                    Membership          renewals          
  -------------------------------------------------------------------------

### 5.6 Organizer portal

  --------------------------------------------------------------------------
  ID                Module             Features            Release
  ----------------- ------------------ ------------------- -----------------
  ORG-01            Onboarding         Application,        R2
                                       profile, agreement  

  ORG-02            Verification       Identity/business   R2
                                       checks and status   

  ORG-03            Dashboard          Events, sales,      R2
                                       attendance,         
                                       performance         

  ORG-04            Event Submission   Draft, submit,      R2
                                       edit, resubmit      

  ORG-05            Moderation         Review, approve,    R2
                                       reject, request     
                                       changes             

  ORG-06            Ticket             Tiers, inventory,   R2
                    Configuration      price, limits       

  ORG-07            Attendee           Attendee list and   R2
                    Management         permitted exports   

  ORG-08            Check-in           Event-scoped        R2
                                       scanning            

  ORG-09            Reports            Sales, conversion,  R2
                                       attendance, refunds 

  ORG-10            Settlements        Commission, fees,   R2
                                       statements, payouts 

  ORG-11            Support/Disputes   Organizer support   R2
                                       and dispute         
                                       workflow            
  --------------------------------------------------------------------------

### 5.7 Vendor, venue and partner management

  -----------------------------------------------------------------------
  ID                Module            Features          Release
  ----------------- ----------------- ----------------- -----------------
  VEN-01            Registration      Profile,          R2
                                      contacts,         
                                      regions,          
                                      onboarding        

  VEN-02            Verification      Documents,        R2
                                      approval, expiry  

  VEN-03            Categories        Catering, decor,  R2
                                      photography, DJ,  
                                      AV, transport,    
                                      artists,          
                                      production        

  VEN-04            Venue Directory   Capacity,         R2
                                      facilities,       
                                      location,         
                                      availability      

  VEN-05            Discovery         Search, filter,   R2
                                      shortlist         

  VEN-06            Quote Requests    Scope,            R2
                                      requirements,     
                                      deadline, quotes  

  VEN-07            Vendor Booking    Assignment,       R2
                                      confirmation,     
                                      cancellation,     
                                      changes           

  VEN-08            Payments          Advance,          R2
                                      milestone,        
                                      balance,          
                                      settlement        

  VEN-09            Performance       Ratings,          R2
                                      feedback,         
                                      reliability,      
                                      issues            

  VEN-10            Documents         Agreements,       R2
                                      invoices,         
                                      compliance        
  -----------------------------------------------------------------------

### 5.8 CRM, sales and marketing

  ---------------------------------------------------------------------------
  ID                Module            Features              Release
  ----------------- ----------------- --------------------- -----------------
  CRM-01            Lead Capture      Website, phone,       R1
                                      social, referral,     
                                      manual                

  CRM-02            Lead Sources      Source, campaign,     R1
                                      landing page,         
                                      attribution           

  CRM-03            Assignment        Manual/round-robin,   R1
                                      ownership, history    

  CRM-04            Sales Pipeline    New, contacted,       R1
                                      qualified, proposal,  
                                      negotiation,          
                                      won/lost/on hold      

  CRM-05            Follow-ups        Calls, meetings,      R1
                                      tasks, reminders, due 
                                      dates                 

  CRM-06            Customer          Individual/company,   R1
                    Management        history, duplicate    
                                      handling              

  CRM-07            Proposal          Revisions, status,    R1
                    Management        validity, conversion  

  CRM-08            Contract          Agreements and        R1 basic
                    Management        approvals             

  CRM-09            Corporate         Companies, contacts,  R2
                    Accounts          opportunities         

  CRM-10            Campaigns         Campaign tracking and R2
                                      performance           

  CRM-11            Ambassador        Campus/community      R2
                    Management        ambassadors and       
                                      rewards               

  CRM-12            Marketing         Consented segments    R3
                    Automation        and journeys          

  CRM-13            AI Marketing      Event copy and        R4
                    Assistant         campaign ideas        
  ---------------------------------------------------------------------------

### 5.9 Finance and accounting

  -------------------------------------------------------------------------
  ID                Module              Features          Release
  ----------------- ------------------- ----------------- -----------------
  FIN-01            Transaction Ledger  Attempts,         R1
                                        captures,         
                                        refunds, gateway  
                                        references,       
                                        reconciliation    

  FIN-02            Invoices/Receipts   Customer invoice  R1
                                        and receipt       

  FIN-03            Expenses            Category,         R1
                                        attachment,       
                                        approval          

  FIN-04            Event Profitability Revenue, direct   R1
                                        costs, margin,    
                                        variance          

  FIN-05            Refund Accounting   Reason, amount,   R1
                                        approval, gateway 
                                        result            

  FIN-06            Discount Tracking   Funding source    R1
                                        and impact        

  FIN-07            Tax Configuration   Tax settings and  R1
                                        reports; finance  
                                        review            

  FIN-08            Organizer           Rules and         R2
                    Commission          statements        

  FIN-09            Organizer           Approval and      R2
                    Settlements         reconciliation    

  FIN-10            Vendor Settlements  Payables and      R2
                                        milestone         
                                        payments          

  FIN-11            Membership Billing  Recurring billing R3
                                        and entitlement   

  FIN-12            Sponsorship Revenue Packages,         R2
                                        invoices,         
                                        deliverables      
  -------------------------------------------------------------------------

### 5.10 Admin application and platform control

  -----------------------------------------------------------------------------------------------------------------
  ID                Module              Features                                                  Release
  ----------------- ------------------- --------------------------------------------------------- -----------------
  ADM-01            Dashboard           KPIs, approvals, sales, events, alerts, tasks             R1

  ADM-02            User Management     Create/invite, activate, deactivate, suspend              R1

  ADM-03            RBAC Role           Create, edit, clone, activate/deactivate roles            R1
                    Management                                                                    

  ADM-04            Permission          Central module/resource/action registry                   R1
                    Catalogue                                                                     

  ADM-05            Role-Permission     Read/create/update/delete/publish/approve/refund/export   R1
                    Mapping             etc.                                                      

  ADM-06            User-Role           Multiple roles, effective dates, history                  R1
                    Assignment                                                                    

  ADM-07            User Overrides      Explicit allow/deny, reason, expiry and audit             R1

  ADM-08            Scope Access        City, event, assigned lead, owned record, department      R1

  ADM-09            Permission Preview  Simulate effective permissions before save                R1

  ADM-10            RBAC Audit          Actor, target, timestamp, before/after, reason            R1

  ADM-11            Session Management  View/revoke sessions, force logout                        R1

  ADM-12            CMS                 Pages, banners, FAQs, testimonials, policies, blogs       R1

  ADM-13            Event               Create, review, publish, suspend, cancel                  R1
                    Administration                                                                

  ADM-14            Booking             Orders, tickets, customer support actions                 R1
                    Administration                                                                

  ADM-15            Payment             Transactions, refund approval, reconciliation             R1
                    Administration                                                                

  ADM-16            Organizer           Verification, approvals, suspension                       R2
                    Administration                                                                

  ADM-17            Vendor              Verification, approvals, suspension                       R2
                    Administration                                                                

  ADM-18            Notification        Email/push/SMS/WhatsApp templates and logs                R1
                    Templates                                                                     

  ADM-19            Support Desk        Cases, assignments, SLA, escalation                       R1

  ADM-20            Audit/Activity Logs Searchable sensitive activity history                     R1

  ADM-21            System Settings     Categories, locations, fees, policies, integrations       R1

  ADM-22            Reports/Analytics   Business, event, sales, booking, CRM, finance             R1

  ADM-23            Data Export         Permission-gated export, purpose capture and audit        R1

  ADM-24            Feature Flags       Environment/role/city rollout controls                    R1 foundation
  -----------------------------------------------------------------------------------------------------------------

### 5.11 Notifications and communication

  ---------------------------------------------------------------------------
  ID                Module                Features          Release
  ----------------- --------------------- ----------------- -----------------
  NOT-01            Email                 Transactional     R1
                                          templates,        
                                          retries, delivery 
                                          logs              

  NOT-02            Push                  Android/iOS       R1
                                          device            
                                          registration and  
                                          delivery          

  NOT-03            SMS/OTP               Verification and  R1
                                          critical          
                                          transactional SMS 

  NOT-04            WhatsApp              Approved          R2
                                          templates and     
                                          consented updates 

  NOT-05            In-app Inbox          Notification      R2
                                          history/read      
                                          state             

  NOT-06            Event Broadcasts      Event-specific    R1
                                          updates and       
                                          urgent notices    

  NOT-07            Preferences/Consent   Channel           R1
                                          preferences,      
                                          opt-in/out,       
                                          suppression       

  NOT-08            Delivery Monitoring   Provider status,  R1
                                          retry, failure,   
                                          deduplication     
  ---------------------------------------------------------------------------

### 5.12 Analytics and reporting

  ------------------------------------------------------------------------
  ID                Module            Features           Release
  ----------------- ----------------- ------------------ -----------------
  ANA-01            Business          Revenue, bookings, R1
                    Dashboard         leads, events,     
                                      actions            

  ANA-02            Booking Funnel    Event view,        R1
                                      checkout, payment  
                                      success/failure    

  ANA-03            Event Performance Sales, capacity,   R1
                                      attendance,        
                                      refunds, feedback  

  ANA-04            CRM Funnel        Response time,     R1
                                      stage conversion,  
                                      proposal win rate  

  ANA-05            Finance Reports   Revenue, costs,    R1
                                      margin, refunds,   
                                      outstanding        

  ANA-06            Retention         Repeat booking and R2
                                      attendance cohorts 

  ANA-07            Organizer         Organizer sales    R2
                    Analytics         and attendance     

  ANA-08            Sponsor Reporting Registration,      R2
                                      attendance,        
                                      activation results 

  ANA-09            AI Insights       Natural-language   R4
                                      insights and       
                                      forecasting        
  ------------------------------------------------------------------------

## 6. Release 1 scope and exclusions

**Included:** customer web/Android/iOS; authentication/profile; event
discovery/details; managed-event service catalogue/enquiries;
checkout/payment; booking history/tickets; QR check-in; refunds; basic
coupons; CRM/leads/follow-ups/proposals; basic event workspace/tasks/run
sheet/budget/incidents; admin web; full MVP RBAC; CMS; support;
transactional email/push/SMS as selected; reports/audit/settings.

**Excluded:** organizer self-service and payouts; vendor
marketplace/self-service; open social network and direct attendee
messaging; algorithmic dating matching; memberships/loyalty; AI
concierge/planner; dynamic pricing; multi-city operations beyond Jaipur
launch; separate native admin app.

## 7. Mandatory RBAC requirements (R1)

Default editable role templates: Super Admin, Admin, Event Manager,
Sales Manager, Sales Executive, Finance Manager, Marketing/Content
Manager, Support Executive, Check-in Staff, Viewer.

Permission actions: read/list/detail, create, update, delete/archive,
publish/unpublish, approve/reject, assign/reassign, cancel/postpone,
refund/adjust, check-in/undo, import/export/download, settings
management, user/role/permission management.

Permission examples: `events.read`, `events.create`, `events.publish`,
`bookings.read`, `payments.refund`, `reports.export`,
`rbac.roles.manage`.

Scope types: global, department, city, event, assigned lead and owned
record. Deny by default. Enforce every protected API and service
operation. Prevent self-escalation and unauthorized delegation. Protect
last active Super Admin. Audit changes with before/after, actor, target,
timestamp and reason. Permission preview must calculate effective role
grants, overrides and scopes. Revoke/refresh sessions after critical
access changes. Sensitive exports, refunds and payment access require
explicit permissions. No wildcard should grant future permissions
automatically.

## 8. Core customer and operational journeys

**Ticket:** discover → event detail → ticket selection → attendee
details → payment → verified webhook → order confirmation → QR ticket →
reminder → check-in → feedback.

**Managed event:** enquiry → lead assignment → qualification → follow-up
→ proposal → approval/advance → event workspace → tasks/vendors/run
sheet/budget → execution/incident handling → expenses/closure →
feedback/profitability.

**RBAC:** create role → configure action/scope permissions → preview →
assign role with reason/effective period → backend enforcement → audit →
revoke/refresh session when needed.

## 9. Business rules

-   Inventory holds and decrement must be atomic; never oversell.
-   Browser redirect cannot establish payment success; verified server
    webhook is authoritative.
-   Webhooks, checkout and refund operations must be idempotent.
-   QR ticket IDs must be opaque and single-use at check-in.
-   Refund eligibility follows the published policy; exceptions need
    authorized approval and audit.
-   Cancellation/postponement triggers communication and refund
    workflow.
-   Attendee data is private by default; social connections are opt-in.
-   Publish, price change, refund, export and permission management are
    restricted.
-   Fees, taxes, eligibility and cancellation terms are disclosed before
    purchase.
-   Vendor/organizer verification status must accurately reflect checks
    completed.

## 10. Non-functional requirements

-   Mobile-first responsive; accessible core journeys targeting WCAG 2.2
    AA.
-   SEO metadata, canonical URLs, sitemap and structured data for public
    event pages.
-   Public-page LCP target ≤2.5s at 75th percentile where measurable.
-   Initial booking-surface availability target 99.5% monthly.
-   HTTPS, secure session/token storage, strong password hashing, rate
    limiting, validation, secure headers and secret management.
-   Backend authorization on every protected resource; audit sensitive
    operations.
-   Webhook signature verification, idempotency and reconciliation.
-   Data minimization, consent, retention and applicable Indian
    privacy/consumer/tax/payment compliance.
-   Structured logs, request IDs, error monitoring, uptime and payment
    alerts.
-   Automated backups and tested restore.
-   English at launch; design for Hindi and future localization;
    timezone-aware events and INR formatting.

## 11. Integrations (proposed)

  -----------------------------------------------------------------------
  Capability                          Proposed integration
  ----------------------------------- -----------------------------------
  Payments                            Razorpay, subject to merchant
                                      onboarding

  Email                               Transactional email provider with
                                      domain authentication

  OTP/SMS                             India-compliant SMS provider and
                                      applicable template/DLT setup

  Push                                Firebase Cloud Messaging and Apple
                                      Push Notification service

  Maps                                Google Maps or Mapbox, based on
                                      cost/licensing

  Media                               S3-compatible object storage + CDN

  Analytics                           Privacy-conscious product analytics

  Error monitoring                    Sentry or equivalent
  -----------------------------------------------------------------------

## 12. KPIs

Acquisition: qualified traffic, source mix, event views, enquiries.
Conversion: event-view-to-checkout, checkout-to-paid,
enquiry-to-proposal, proposal win rate. Ticketing: sell-through, average
order value, payment success, refunds. Operations: lead response,
proposal turnaround, task completion, vendor reliability. Finance: event
gross margin and budget variance. Experience: attendance/no-show, CSAT,
incident rate. Retention: repeat booking/attendance. Reliability:
availability, crash-free sessions, webhook processing and reconciliation
variance.

## 13. Risks and mitigations

Low launch inventory → secure initial event/venue supply. High CAC →
owned event IP, communities and referral tracking. Payment mismatch →
webhook-first ledger/reconciliation. Cancellation/vendor failure →
backup vendors and contingency communication. Safety incident → trained
hosts, code of conduct, reporting and escalation. Unauthorized access →
RBAC, scopes, MFA, audit. Scope creep → four-release gates.
Cross-platform inconsistency → shared API contracts and automated tests.

## 14. Release 1 acceptance criteria

1.  Customers can discover and book on web, Android and iOS.
2.  Payments are confirmed only by verified server-side provider events.
3.  Orders issue unique QR tickets; duplicate check-in is rejected.
4.  Customers see bookings and receive confirmations/reminders/changes.
5.  Managed-event enquiries enter CRM and can be assigned/tracked.
6.  Sales can manage follow-ups and proposals.
7.  Operations can manage event tasks, run sheet, budget and incidents.
8.  Admin can manage events, orders, refunds, CMS and support within
    permissions.
9.  RBAC is enforced at module/action/resource scope on backend APIs.
10. Sensitive changes, refunds and exports are audited.
11. Critical flows pass automated tests and cross-platform UAT.
12. Backup restore, monitoring, rollback and production runbooks are
    verified.
13. Legal, privacy, refund and event safety policies are approved.

## 15. Open founder decisions

First 3--5 owned event formats; ticket fee model; cancellation/refund
policy; guest checkout vs mandatory account (recommended guest checkout
with verified contact); gateway and settlement account; email/OTP/push
provider; role owners and approval thresholds; check-in device/offline
contingency; pilot KPIs and launch budget; legal review.

## 16. Assumptions and glossary

Jaipur is the initial city; business is hybrid; customer channels are
web/Android/iOS; admin is web; organizer/vendor self-service is R2;
social community is R3; AI/multi-city is R4; TypeScript and PostgreSQL
are preferred; Razorpay is proposed, not confirmed; R1 uses a modular
monolith.

**RBAC:** Role-Based Access Control. **Owned event:** hosted/operated by
Last Promise. **Managed event:** delivered as a service for a client.
**Webhook:** server-to-server provider event. **Idempotency:** retries
do not duplicate business/financial effects.

------------------------------------------------------------------------

**End of PRD v2.0**
