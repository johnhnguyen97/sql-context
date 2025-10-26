# SQL-Context Examples

Detailed query examples with expected outputs.

---

## Table of Contents

1. [Basic Searches](#basic-searches)
2. [Finding Specific Procedures](#finding-specific-procedures)
3. [Dependency Analysis](#dependency-analysis)
4. [Impact Analysis](#impact-analysis)
5. [Pattern Discovery](#pattern-discovery)
6. [Advanced Filtering](#advanced-filtering)
7. [Code Quality Checks](#code-quality-checks)
8. [Workflow Understanding](#workflow-understanding)

---

## Basic Searches

### Example 1: Simple Keyword Search

**Query:**
```
Find procedures related to customers
```

**SQL-Context Response:**
```
Found 23 procedures related to customers:

Top Results:

1. sp_GetCustomerDetails (relevance: 96%)
   File: /customers/sp_GetCustomerDetails.sql
   Purpose: Retrieves complete customer information
   Tables: Customers, Addresses, PaymentMethods
   Lines: 45

2. sp_CreateCustomer (relevance: 94%)
   File: /customers/sp_CreateCustomer.sql
   Purpose: Creates new customer account with validation
   Tables: Customers, Addresses
   Lines: 89

3. sp_UpdateCustomerProfile (relevance: 92%)
   File: /customers/sp_UpdateCustomerProfile.sql
   Purpose: Updates customer profile information
   Tables: Customers, AuditLog
   Lines: 67

[20 more results...]

Use filters to narrow down or ask for specific procedures.
```

---

### Example 2: Semantic Search (No Exact Keyword Match)

**Query:**
```
Find procedures that send emails
```

**SQL-Context Response:**
```
Found 8 procedures that send emails (semantic match):

1. sp_SendOrderConfirmation (relevance: 98%)
   - Sends order confirmation to customers
   - Uses: EmailQueue, EmailTemplates
   - Called after: Order creation

2. sp_SendPasswordReset (relevance: 95%)
   - Sends password reset link
   - Uses: EmailQueue, PasswordResetTokens

3. sp_NotifyLowInventory (relevance: 87%)
   - Alerts warehouse when stock is low
   - Uses: EmailQueue, InventoryAlerts

Note: These procedures don't contain the word "email" but were found
through semantic understanding (they use EmailQueue, send notifications).
```

**Why This Works:**
SQL-Context understood that "send emails" relates to email queues, notifications, and communication procedures even without exact keyword matches.

---

## Finding Specific Procedures

### Example 3: Get Procedure with Code

**Query:**
```
Show me sp_ProcessOrder
```

**SQL-Context Response:**
```
Procedure: sp_ProcessOrder
File: /orders/sp_ProcessOrder.sql
Lines: 1-145
Last Modified: 2024-03-15

Full Code:
───────────────────────────────────────────
CREATE PROCEDURE sp_ProcessOrder
    @CustomerID INT,
    @OrderItems XML,
    @PaymentMethod VARCHAR(20)
AS
BEGIN
    SET NOCOUNT ON;

    DECLARE @OrderID INT;
    DECLARE @TotalAmount DECIMAL(10,2);

    BEGIN TRY
        BEGIN TRANSACTION

        -- Validate customer
        IF NOT EXISTS (SELECT 1 FROM Customers
                      WHERE CustomerID = @CustomerID
                      AND Status = 'Active')
        BEGIN
            THROW 50001, 'Invalid or inactive customer', 1;
        END

        -- Create order header
        INSERT INTO Orders (CustomerID, OrderDate, Status)
        VALUES (@CustomerID, GETDATE(), 'Pending');

        SET @OrderID = SCOPE_IDENTITY();

        -- Process order items
        INSERT INTO OrderItems (OrderID, ProductID, Quantity, Price)
        SELECT
            @OrderID,
            Item.value('@ProductID', 'INT'),
            Item.value('@Quantity', 'INT'),
            Item.value('@Price', 'DECIMAL(10,2)')
        FROM @OrderItems.nodes('/Items/Item') AS Items(Item);

        -- Calculate total
        EXEC @TotalAmount = sp_CalculateOrderTotal @OrderID;

        -- Validate inventory
        EXEC sp_ValidateInventory @OrderID;

        -- Update order with total
        UPDATE Orders
        SET TotalAmount = @TotalAmount
        WHERE OrderID = @OrderID;

        COMMIT TRANSACTION;

        RETURN @OrderID;

    END TRY
    BEGIN CATCH
        IF @@TRANCOUNT > 0
            ROLLBACK TRANSACTION;

        INSERT INTO ErrorLog (ErrorMessage, ErrorProcedure)
        VALUES (ERROR_MESSAGE(), 'sp_ProcessOrder');

        THROW;
        RETURN -1;
    END CATCH
END
───────────────────────────────────────────

Metadata:
- Parameters: 3 inputs, returns OrderID
- Complexity: Medium (145 lines, 3 nested levels)
- Error Handling: Yes (TRY/CATCH with transaction rollback)
- Tables: Customers, Orders, OrderItems
- Calls: sp_CalculateOrderTotal, sp_ValidateInventory
```

---

### Example 4: Get Procedure with Dependencies

**Query:**
```
Show me sp_ProcessOrder with its dependencies
```

**SQL-Context Response:**
```
Procedure: sp_ProcessOrder
[Code shown above]

Dependencies:
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

CALLED BY (who uses this procedure):
├─ sp_WebCheckout
│  Purpose: Web application order processing
│  File: /web/sp_WebCheckout.sql
│
├─ sp_PhoneOrder
│  Purpose: Call center order entry
│  File: /callcenter/sp_PhoneOrder.sql
│
└─ sp_B2BOrderImport
   Purpose: Bulk order import from partners
   File: /b2b/sp_B2BOrderImport.sql

CALLS (procedures this one depends on):
├─ sp_ValidateInventory
│  Purpose: Check product availability
│  Returns: 0 if OK, -1 if insufficient
│
└─ sp_CalculateOrderTotal
   Purpose: Calculate order total with tax
   Returns: Total amount

TABLES USED:
├─ Customers (SELECT)
│  Columns: CustomerID, Status
│
├─ Orders (INSERT, UPDATE)
│  Operations: Create order, update total
│
└─ OrderItems (INSERT)
   Operations: Add line items

DEPENDENCY DEPTH: 2 levels shown
Use "3 levels deep" for more detail
```

---

## Dependency Analysis

### Example 5: Full Dependency Tree

**Query:**
```
Analyze dependencies for sp_ProcessPayment, 3 levels deep
```

**SQL-Context Response:**
```
Dependency Analysis: sp_ProcessPayment
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Level 1: sp_ProcessPayment
│
├─ Called By:
│  ├─ sp_CompleteOrder (web checkout)
│  ├─ sp_ProcessSubscription (recurring)
│  └─ sp_ManualPayment (admin tool)
│
└─ Calls:
   ├─ sp_ValidatePaymentMethod
   ├─ sp_ChargePayment
   └─ sp_SendPaymentReceipt

Level 2: Dependencies of Dependencies
│
├─ sp_ValidatePaymentMethod
│  └─ Calls:
│     ├─ sp_CheckFraudScore
│     └─ sp_ValidateCreditCard
│
├─ sp_ChargePayment
│  └─ Calls:
│     ├─ sp_LogPaymentAttempt
│     └─ External API (Stripe)
│
└─ sp_SendPaymentReceipt
   └─ Calls:
      └─ sp_QueueEmail

Level 3: Leaf Dependencies
│
├─ sp_CheckFraudScore
│  └─ Calls: [No further dependencies]
│
├─ sp_ValidateCreditCard
│  └─ Calls: [No further dependencies]
│
├─ sp_LogPaymentAttempt
│  └─ Calls: [No further dependencies]
│
└─ sp_QueueEmail
   └─ Calls: [No further dependencies]

Summary:
─────────────────────────────────────────
Total Procedures in Chain: 11
Maximum Depth: 3 levels
Entry Points: 3 (web, recurring, manual)
External Dependencies: Stripe API
Critical Path: Payment validation → fraud check

Impact Analysis:
- Modifying sp_ProcessPayment affects 3 callers
- Modifying sp_ValidatePaymentMethod affects payment flow
- sp_CheckFraudScore is a leaf (safe to modify)
```

---

## Impact Analysis

### Example 6: Table Impact Analysis

**Query:**
```
What procedures use the Orders table?
```

**SQL-Context Response:**
```
Table Impact Analysis: Orders
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Total Procedures: 28

READING (SELECT):
────────────────────────────────────────
1. sp_GetOrderDetails (lines 15-34)
   - Reads: OrderID, CustomerID, TotalAmount, Status

2. sp_GetCustomerOrders (lines 23-45)
   - Reads: All columns
   - Joins with: OrderItems, Customers

3. sp_CalculateRevenue (lines 45-89)
   - Reads: TotalAmount, OrderDate
   - Used for: Reporting

[15 more read operations...]

WRITING (INSERT/UPDATE/DELETE):
────────────────────────────────────────
1. sp_ProcessOrder (INSERT at line 45)
   - Creates new orders
   - Critical: Yes (main order creation)

2. sp_UpdateOrderStatus (UPDATE at line 67)
   - Modifies: Status, UpdatedDate
   - Critical: Yes (workflow state)

3. sp_CancelOrder (UPDATE at line 89, potential DELETE)
   - Modifies: Status = 'Cancelled'
   - May delete: Pending orders
   - Critical: High (financial impact)

[8 more write operations...]

IMPACT ASSESSMENT:
────────────────────────────────────────
Schema Change Risk: HIGH

If you modify the Orders table:
• Adding column: LOW RISK
  - Existing procedures will continue working
  - Update procedures as needed over time

• Removing column: HIGH RISK
  - Must check all 28 procedures
  - Focus on: TotalAmount (used in 15 procs)
            Status (used in 12 procs)

• Renaming column: CRITICAL RISK
  - All 28 procedures need updates
  - Estimated effort: 6-8 hours
  - Recommend: Create view with old column names first

Recommendation: Review all write operations before any schema change.
```

---

### Example 7: Cross-Procedure Impact

**Query:**
```
If I change sp_ValidateInventory, what else is affected?
```

**SQL-Context Response:**
```
Impact Analysis: sp_ValidateInventory
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

DIRECT IMPACT (procedures that call this):
├─ sp_ProcessOrder (line 78)
│  Impact: Critical - main order flow
│  Usage: Validates before order confirmation
│
├─ sp_ProcessWebCheckout (line 123)
│  Impact: Critical - web sales
│  Usage: Pre-purchase validation
│
├─ sp_QuoteGeneration (line 45)
│  Impact: Medium - quotes only
│  Usage: Check availability for quotes
│
└─ sp_RestockAlert (line 67)
   Impact: Low - monitoring only
   Usage: Determines if restock needed

INDIRECT IMPACT (callers of callers):
├─ sp_WebCheckout → sp_ProcessOrder → THIS
├─ sp_PhoneOrder → sp_ProcessOrder → THIS
├─ sp_B2BImport → sp_ProcessOrder → THIS
└─ sp_MobileCheckout → sp_ProcessWebCheckout → THIS

Total Affected Procedures: 8 direct + 4 indirect = 12

SIGNATURE ANALYSIS:
Current: sp_ValidateInventory (@OrderID INT)
Returns: 0 = OK, -1 = Insufficient inventory

⚠️ Breaking Change Warnings:
• Changing parameters: Will break 4 callers
• Changing return values: May break error handling
• Adding new validations: May reject previously valid orders

TESTING REQUIREMENTS:
• Unit test: sp_ValidateInventory with various scenarios
• Integration test: Full order flow (sp_ProcessOrder)
• Regression test: All 4 direct callers
• Performance test: Called 1000+ times/day

Recommendation: Create v2 procedure, migrate callers gradually
```

---

## Pattern Discovery

### Example 8: Error Handling Patterns

**Query:**
```
Show me error handling patterns in our codebase
```

**SQL-Context Response:**
```
Error Handling Patterns Analysis
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Pattern 1: Transaction with TRY/CATCH (Most Common)
Used in: 47 procedures (65%)
────────────────────────────────────────
BEGIN TRY
    BEGIN TRANSACTION

    -- Business logic here

    COMMIT TRANSACTION
    RETURN 0  -- Success
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION

    -- Log error
    INSERT INTO ErrorLog (...)
    VALUES (ERROR_MESSAGE(), ERROR_PROCEDURE(), ...)

    THROW  -- Re-throw to caller
    RETURN -1
END CATCH

Examples using this pattern:
• sp_ProcessOrder
• sp_ProcessPayment
• sp_UpdateCustomerProfile
• [44 more...]

────────────────────────────────────────

Pattern 2: Simple TRY/CATCH (No Transaction)
Used in: 18 procedures (25%)
────────────────────────────────────────
BEGIN TRY
    -- Read-only operations
END TRY
BEGIN CATCH
    -- Log and return error
    RETURN -1
END CATCH

Examples:
• sp_GetCustomerDetails
• sp_SearchProducts
• [16 more...]

────────────────────────────────────────

Pattern 3: Custom Error Codes
Used in: 7 procedures (10%)
────────────────────────────────────────
IF @ValidationFails
    THROW 50001, 'Invalid customer ID', 1

IF @InsufficientFunds
    THROW 50002, 'Insufficient account balance', 1

Custom Error Codes:
• 50001-50010: Validation errors
• 50011-50020: Business rule violations
• 50021-50030: External service errors

────────────────────────────────────────

INCONSISTENCIES FOUND:
⚠️ 5 procedures have NO error handling
• sp_LegacyImport (legacy code)
• sp_TempDataCleanup (needs review)
• sp_UtilityFunction (low risk)
• sp_DebugHelper (dev only)
• sp_QuickFix2023 (technical debt)

Recommendation: Standardize on Pattern 1 for all data modifications
```

---

### Example 9: Transaction Patterns

**Query:**
```
How do we handle transactions in payment procedures?
```

**SQL-Context Response:**
```
Transaction Patterns in Payment Procedures
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Analyzed: 15 payment-related procedures

Standard Pattern (12/15 procedures):
────────────────────────────────────────
BEGIN TRY
    BEGIN TRANSACTION

    -- 1. Validation (rollback on failure)
    IF [validation condition]
        THROW 50001, 'Validation failed', 1

    -- 2. Financial operations (atomic)
    UPDATE Accounts SET Balance = Balance - @Amount...
    INSERT INTO Transactions...

    -- 3. Related updates
    UPDATE Orders SET PaymentStatus = 'Paid'...

    -- 4. Audit logging
    INSERT INTO AuditLog...

    COMMIT TRANSACTION
    RETURN 0

END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0
        ROLLBACK TRANSACTION

    -- Critical: Log payment failures
    INSERT INTO PaymentErrors...

    THROW
    RETURN -1
END CATCH

────────────────────────────────────────

Nested Transaction Pattern (2/15 procedures):
────────────────────────────────────────
sp_ProcessPaymentWithRetry uses savepoints:

BEGIN TRANSACTION

    SAVE TRANSACTION PaymentAttempt

    BEGIN TRY
        EXEC sp_ChargePayment...
    END TRY
    BEGIN CATCH
        ROLLBACK TRANSACTION PaymentAttempt
        -- Retry with different payment method
    END CATCH

COMMIT TRANSACTION

────────────────────────────────────────

Multi-Step Pattern (1/15 procedures):
────────────────────────────────────────
sp_ProcessRecurringPayments (batch processing):

BEGIN TRANSACTION

    -- Process multiple payments in single transaction
    DECLARE @PaymentID INT
    DECLARE payment_cursor CURSOR FOR
        SELECT PaymentID FROM PendingPayments

    OPEN payment_cursor
    FETCH NEXT FROM payment_cursor INTO @PaymentID

    WHILE @@FETCH_STATUS = 0
    BEGIN
        BEGIN TRY
            EXEC sp_ProcessSinglePayment @PaymentID
        END TRY
        BEGIN CATCH
            -- Log but continue with next payment
            INSERT INTO FailedPayments...
        END CATCH

        FETCH NEXT FROM payment_cursor INTO @PaymentID
    END

    CLOSE payment_cursor
    DEALLOCATE payment_cursor

COMMIT TRANSACTION

────────────────────────────────────────

Best Practices Observed:
✓ Always wrap financial operations in transactions
✓ Validate before modifying data
✓ Log payment failures to dedicated table
✓ Use explicit ROLLBACK on error
✓ Return status codes (0 = success, negative = error)

Anti-Patterns to Avoid:
✗ Never commit partial payment data
✗ Don't suppress payment errors (always throw)
✗ Avoid long-running transactions (deadlock risk)
```

---

## Advanced Filtering

### Example 10: Complex Search with Filters

**Query:**
```
Find procedures that:
- Update the Orders table
- Have error handling with TRY/CATCH
- Don't have transaction management
```

**SQL-Context Response:**
```
Advanced Search Results
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Filters Applied:
✓ Updates Orders table
✓ Has TRY/CATCH error handling
✓ Missing transaction management

Found: 3 procedures (potential bugs!)

1. sp_QuickStatusUpdate
   File: /orders/sp_QuickStatusUpdate.sql
   Lines: 25-45
   ⚠️ Issue: Updates Orders without transaction

   Code snippet (line 35):
   ───────────────────────────
   BEGIN TRY
       UPDATE Orders
       SET Status = @NewStatus
       WHERE OrderID = @OrderID
   END TRY
   BEGIN CATCH
       INSERT INTO ErrorLog...
   END CATCH
   ───────────────────────────

   Risk: HIGH - Status update could fail partially
   Recommendation: Wrap in BEGIN/COMMIT TRANSACTION

2. sp_UpdateOrderNotes
   File: /orders/sp_UpdateOrderNotes.sql
   Lines: 15-35
   ⚠️ Issue: Updates without transaction

   Risk: MEDIUM - Notes are non-critical
   Recommendation: Add transaction for consistency

3. sp_LegacyOrderUpdate
   File: /legacy/sp_LegacyOrderUpdate.sql
   Lines: 45-89
   ⚠️ Issue: Legacy code, no transactions

   Risk: HIGH - Used in critical path
   Recommendation: Refactor to use standard pattern

────────────────────────────────────────
Action Items:
1. Review sp_QuickStatusUpdate (highest priority)
2. Add transactions to all 3 procedures
3. Add integration tests to verify atomicity
```

---

## Code Quality Checks

### Example 11: Finding Potential Performance Issues

**Query:**
```
Find procedures with cursors or loops that might have performance issues
```

**SQL-Context Response:**
```
Performance Analysis: Cursors and Loops
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Found: 12 procedures using cursors

HIGH PRIORITY (Hot Path):
────────────────────────────────────────
1. sp_CalculateDailyRevenue
   Cursor: Loops through all orders (avg 5000/day)
   Performance: ~45 seconds

   Current Code (lines 34-67):
   ───────────────────────────
   DECLARE order_cursor CURSOR FOR
       SELECT OrderID, TotalAmount FROM Orders
       WHERE OrderDate = @TargetDate

   OPEN order_cursor
   FETCH NEXT FROM order_cursor INTO @OrderID, @Amount

   WHILE @@FETCH_STATUS = 0
   BEGIN
       -- Calculate revenue per order
       SET @TotalRevenue = @TotalRevenue + @Amount
       FETCH NEXT FROM order_cursor...
   END
   ───────────────────────────

   ✅ Optimized Alternative (set-based):
   ───────────────────────────
   SELECT @TotalRevenue = SUM(TotalAmount)
   FROM Orders
   WHERE OrderDate = @TargetDate
   ───────────────────────────

   Expected Improvement: 45s → <1s (98% faster)

────────────────────────────────────────

2. sp_ProcessRecurringPayments
   Cursor: Processes subscriptions (avg 2000)
   Performance: ~2 minutes

   Analysis: Cursor necessary (calls external payment API)
   Recommendation: Optimize by batching API calls
   Current: 1 API call per iteration
   Proposed: Batch 100 subscriptions per call
   Expected Improvement: 2min → 20sec

────────────────────────────────────────

MEDIUM PRIORITY:
• sp_GenerateMonthlyReports (1x/month, acceptable)
• sp_DataMigration (one-time scripts, OK)
• sp_AuditArchive (runs off-hours, OK)

────────────────────────────────────────

LOW PRIORITY:
• sp_AdminUtility (manual use only)
• sp_DebugDataDump (dev tool)

────────────────────────────────────────

Summary:
• 2 high-priority optimizations
• Estimated total time saved: ~44 seconds per run
• Daily savings: ~44 sec × 365 days = 4.4 hours/year
```

---

## Workflow Understanding

### Example 12: Understanding Business Process

**Query:**
```
How does the order fulfillment process work?
```

**SQL-Context Response:**
```
Order Fulfillment Workflow
━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━

Entry Point: Order Creation
────────────────────────────────────────
sp_ProcessOrder (Web/Phone/API)
│
├─ Validates customer
├─ Checks inventory
├─ Creates order record
└─ Returns OrderID

Status: Orders.Status = 'Pending'

────────────────────────────────────────

Step 2: Payment Processing
────────────────────────────────────────
sp_ProcessPayment
│
├─ Validates payment method
├─ Charges customer
├─ Records transaction
└─ Updates order status

Status: Orders.Status = 'Paid'

Trigger: sp_OrderStatusTrigger fires
Action: Inserts into FulfillmentQueue

────────────────────────────────────────

Step 3: Inventory Reservation
────────────────────────────────────────
sp_ReserveInventory (triggered by queue)
│
├─ Locks inventory items
├─ Creates pick list
└─ Notifies warehouse

Status: Orders.Status = 'Reserved'
       Inventory.Status = 'Reserved'

────────────────────────────────────────

Step 4: Picking & Packing
────────────────────────────────────────
sp_UpdatePickStatus (called by warehouse system)
│
├─ Marks items as picked
├─ Creates shipping label
└─ Calculates actual weight

Status: Orders.Status = 'Packed'

────────────────────────────────────────

Step 5: Shipping
────────────────────────────────────────
sp_ShipOrder
│
├─ Creates shipment record
├─ Updates tracking number
├─ Sends notification email
└─ Updates inventory

Status: Orders.Status = 'Shipped'
       Inventory.Quantity -= Amount

Notification: sp_SendShipmentNotification

────────────────────────────────────────

Step 6: Delivery Confirmation
────────────────────────────────────────
sp_ConfirmDelivery (webhook from carrier)
│
├─ Updates delivery date
├─ Closes order
└─ Triggers feedback request

Status: Orders.Status = 'Delivered'

Notification: sp_SendFeedbackRequest

────────────────────────────────────────

Error Handling Paths:
────────────────────────────────────────

Payment Failed:
sp_ProcessPayment → sp_HandlePaymentFailure
└─ Status: 'Payment Failed'
   Action: Send notification, retry logic

Inventory Unavailable:
sp_ReserveInventory → sp_HandleBackorder
└─ Status: 'Backordered'
   Action: Notify customer, create backorder

Shipment Error:
sp_ShipOrder → sp_HandleShipmentError
└─ Status: 'Shipping Error'
   Action: Alert warehouse, investigate

Cancellation:
sp_CancelOrder (can be called from any status)
└─ Releases inventory
   Refunds payment
   Updates status to 'Cancelled'

────────────────────────────────────────

Key Procedures Summary:
1. sp_ProcessOrder (entry)
2. sp_ProcessPayment
3. sp_ReserveInventory
4. sp_UpdatePickStatus
5. sp_ShipOrder
6. sp_ConfirmDelivery
7. sp_CancelOrder (any time)

Tables Involved:
• Orders (main state)
• OrderItems (line items)
• Inventory (stock management)
• Payments (transactions)
• Shipments (tracking)
• Notifications (customer communication)

Average Processing Time:
• Order to Paid: <5 seconds
• Paid to Shipped: 24-48 hours
• Shipped to Delivered: 3-5 days
```

---

## Summary

These examples demonstrate SQL-Context's ability to:

- ✅ Find procedures semantically (not just keywords)
- ✅ Understand dependencies and relationships
- ✅ Analyze impact of changes
- ✅ Discover patterns and best practices
- ✅ Identify code quality issues
- ✅ Map complex business workflows

---

## More Examples?

See [USAGE.md](./USAGE.md) for additional workflow examples and [USE-CASES.md](./USE-CASES.md) for real-world scenarios.
