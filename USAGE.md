# SQL-Context Usage Guide

This guide shows you how to effectively use SQL-Context with your AI assistant to work with T-SQL stored procedures.

## Getting Started

### First Time Setup

After installing and configuring SQL-Context, your first step is indexing your procedures:

**Prompt:**
```
Index my SQL stored procedures from C:/projects/database/stored-procedures
```

**What happens:**
- SQL-Context parses each `.sql` file
- Extracts procedure structure, dependencies, and metadata
- Generates embeddings for semantic search
- Builds searchable index in SQLite database

**Expected output:**
```
Indexed 247 stored procedures
- Found 1,432 table references
- Found 856 procedure calls
- Created 3,891 searchable chunks
Indexing completed in 2m 15s
```

---

## Common Workflows

### 1. Finding Procedures by Functionality

**Scenario:** You need to modify order processing logic but don't know which procedures handle it.

**Prompts:**

```
What procedures are involved in order processing?
```

```
Find procedures that create or update orders
```

```
Show me all procedures that interact with the Orders table
```

**Example Response:**
```
Found 8 procedures related to order processing:

1. sp_CreateOrder (relevance: 0.94)
   - Creates new orders with validation
   - Tables: Orders, OrderItems, Customers
   - Calls: sp_ValidateInventory, sp_CalculateTax

2. sp_UpdateOrderStatus (relevance: 0.89)
   - Updates order status and notifies customer
   - Tables: Orders, OrderHistory
   - Calls: sp_SendOrderNotification

3. sp_CancelOrder (relevance: 0.87)
   - Handles order cancellation and refunds
   - Tables: Orders, OrderItems, Refunds
   - Calls: sp_ProcessRefund, sp_RestoreInventory

[See full code snippets and dependencies below]
```

---

### 2. Understanding Dependencies

**Scenario:** You want to understand what a procedure depends on before modifying it.

**Prompts:**

```
Analyze dependencies for sp_ProcessPayment
```

```
What does sp_ProcessOrder call? Show me 2 levels deep
```

```
Which procedures would be affected if I modify sp_UpdateInventory?
```

**Example Response:**
```
Dependency analysis for sp_ProcessPayment:

Direct Dependencies (Level 1):
├─ Tables Read:
│  ├─ Payments
│  ├─ Orders
│  └─ Customers
├─ Tables Written:
│  ├─ Payments
│  ├─ PaymentHistory
│  └─ Orders (Status column)
└─ Procedures Called:
   ├─ sp_ValidatePaymentMethod
   ├─ sp_ProcessRefund (conditional)
   └─ sp_SendPaymentConfirmation

Indirect Dependencies (Level 2):
└─ sp_ValidatePaymentMethod calls:
   ├─ sp_CheckFraudScore
   └─ sp_ValidateCreditCard
```

---

### 3. Learning Patterns and Best Practices

**Scenario:** You want to follow existing patterns in the codebase.

**Prompts:**

```
Show me how error handling is done in payment procedures
```

```
Find examples of procedures that use transactions
```

```
What's the pattern for logging in our stored procedures?
```

```
Show me procedures with proper input validation
```

**Example Response:**
```
Error handling pattern found in 12 payment-related procedures:

Common Pattern (from sp_ProcessPayment):

BEGIN TRY
    BEGIN TRANSACTION

    -- Validation
    IF @PaymentAmount <= 0
        THROW 50001, 'Invalid payment amount', 1

    -- Main logic
    INSERT INTO Payments (...)

    -- Commit if successful
    COMMIT TRANSACTION

    -- Return success
    RETURN 0

END TRY
BEGIN CATCH
    -- Rollback on error
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION

    -- Log error
    INSERT INTO ErrorLog (...)

    -- Re-throw or return error code
    THROW
    RETURN -1
END CATCH

This pattern is used in:
- sp_ProcessPayment
- sp_ProcessRefund
- sp_TransferFunds
- sp_AdjustBalance
[and 8 more]
```

---

### 4. Impact Analysis

**Scenario:** You need to change a table schema and want to know what will break.

**Prompts:**

```
What procedures read from the Customers table?
```

```
Find all procedures that INSERT into OrderHistory
```

```
Which procedures use the PaymentMethod column?
```

**Example Response:**
```
Found 23 procedures that interact with the Customers table:

Reading (SELECT):
├─ sp_GetCustomerDetails (lines 45-67)
├─ sp_ValidateCustomer (lines 12-24)
├─ sp_CalculateCustomerLifetimeValue (entire procedure)
└─ [18 more]

Writing (INSERT/UPDATE):
├─ sp_CreateCustomer (lines 89-102)
├─ sp_UpdateCustomerStatus (lines 34-45)
└─ sp_MergeCustomerAccounts (lines 156-178)

Impact Assessment:
- Adding column: Low risk (no procedures will break)
- Removing column: High risk if column is:
  • Email (used in 15 procedures)
  • Status (used in 12 procedures)
  • CustomerType (used in 8 procedures)
- Renaming column: Requires updates to all 23 procedures
```

---

### 5. Code Reuse Discovery

**Scenario:** You're about to write new code and want to see if similar logic exists.

**Prompts:**

```
Do we have any procedures that send email notifications?
```

```
Find procedures that calculate discounts
```

```
Show me existing validation patterns for credit cards
```

**Example Response:**
```
Found 7 procedures that send email notifications:

1. sp_SendOrderConfirmation
   - Sends order confirmation emails
   - Uses: Email template system
   - Pattern: Queues email in EmailQueue table

2. sp_SendPasswordReset
   - Sends password reset emails
   - Uses: Token generation
   - Pattern: Direct send via sp_SendEmail

3. sp_NotifyLowInventory
   - Sends inventory alerts
   - Uses: Email template system
   - Pattern: Batches emails, sends daily

Recommendation: Use sp_SendEmail or EmailQueue pattern for consistency
```

---

## Advanced Queries

### Combining Multiple Criteria

```
Find procedures that:
- Update the Orders table
- Call sp_SendNotification
- Have error handling with TRY/CATCH
```

### Temporal Queries (if file metadata is available)

```
What procedures were modified in the last month?
```

```
Show me the newest procedures that handle payments
```

### Cross-Cutting Concerns

```
Which procedures don't have error handling?
```

```
Find procedures that aren't using transactions but should be
```

```
Show me procedures with hardcoded values instead of parameters
```

---

## Best Practices for Prompting

### Be Specific About Intent

**Bad:**
```
Show me order stuff
```

**Good:**
```
Find procedures that create or modify orders, including their dependencies
```

### Use Domain Language

**Good:**
```
What procedures handle refunds and chargebacks?
```

```
Show me the payment processing flow
```

```
Find inventory management procedures
```

### Ask for Context

**Good:**
```
Show me sp_ProcessOrder with all the procedures it calls
```

```
Get sp_UpdateInventory with dependency information
```

### Iterate and Refine

Start broad, then narrow down:

```
1. "What procedures handle customer data?"
2. "Show me the ones that update email addresses"
3. "Get the full code for sp_UpdateCustomerEmail with dependencies"
```

---

## Example Session: Adding a New Feature

**Goal:** Add a feature to send SMS notifications when order status changes.

### Step 1: Understand Current Implementation

```
How do we currently handle order status changes?
```

**Response:** Shows sp_UpdateOrderStatus procedure

### Step 2: Find Similar Features

```
Do we have any procedures that send SMS notifications?
```

**Response:** Found sp_SendSMSAlert in customer service procedures

### Step 3: Analyze Pattern

```
Show me sp_SendSMSAlert with full code and how it's used
```

**Response:** Shows implementation pattern and calling procedures

### Step 4: Check Dependencies

```
What does sp_UpdateOrderStatus call? What tables does it use?
```

**Response:** Shows current dependencies

### Step 5: Plan Implementation

```
Now analyze sp_SendOrderEmail to see the email notification pattern
```

**Response:** Shows email pattern to mirror for SMS

### Step 6: Implement

Based on the patterns discovered, implement the new feature following established conventions.

---

## Troubleshooting Queries

### When Search Returns No Results

**Try:**
- More general terms: "payment" instead of "credit card authorization"
- Different terminology: "customer" vs "client", "order" vs "purchase"
- Broader categories: "notification" instead of "email"

### When Too Many Results

**Refine with:**
- Specific table names: "procedures using OrderItems table"
- Specific operations: "procedures that INSERT into Payments"
- Specific patterns: "procedures with MERGE statements"

### When Results Seem Wrong

**Check:**
- Spelling of procedure/table names
- Use refresh_index if you recently changed files
- Try exact matches: "find procedure named sp_ProcessOrder"

---

## Maintenance Workflows

### After Database Schema Changes

```
1. "What procedures use the Customers table?"
2. Review impacted procedures
3. Update procedures
4. "Refresh the index for ./stored-procedures"
5. Verify: "Search for procedures accessing CustomerEmail column"
```

### Regular Codebase Health Checks

```
"Find procedures without error handling"
"Show me procedures with TODO comments"
"Which procedures are longest/most complex?"
"Find procedures with nested cursors" (anti-pattern)
```

### Before Refactoring

```
1. "Analyze dependencies for sp_LegacyProcedure, 3 levels deep"
2. Document all dependencies
3. "Find similar procedures to sp_LegacyProcedure"
4. Plan migration strategy
5. Refactor with confidence
```

---

## Pro Tips

1. **Index incrementally**: After major changes, run "Refresh the index"

2. **Use natural language**: The semantic search understands intent, not just keywords

3. **Ask for examples**: "Show me an example of..." is very effective

4. **Combine with AI analysis**: After getting code, ask the AI to explain or suggest improvements

5. **Build a knowledge base**: Save common queries and patterns

6. **Leverage metadata**: Dependencies are pre-computed, use them

7. **Think in workflows**: Chain queries together for complex analysis

---

## Quick Reference

### Common Commands

| Intent | Example Prompt |
|--------|----------------|
| Initial setup | "Index my SQL procedures from C:/path/to/sql" |
| Find by function | "Find procedures that handle X" |
| Find by table | "What procedures use the X table?" |
| Get full code | "Show me sp_ProcName with dependencies" |
| Analyze impact | "What depends on sp_ProcName?" |
| Find patterns | "Show me error handling patterns" |
| Update index | "Refresh the index" |

### Next Steps

- Review the [Configuration Guide](./config.example.json) for advanced setup
- Check the [README](./README.md) for architecture details
- See the [PRD](./PRD.md) for implementation roadmap
- Report issues or request features on GitHub

---

**Happy coding! Let AI help you navigate your SQL codebase.**
