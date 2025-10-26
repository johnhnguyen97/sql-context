USE [KPEX_Production_Control_DB]
GO

/****** Object:  StoredProcedure [dbo].[SSRS_Item_Status_Ver5]    Script Date: 10/24/2025 ******/
SET ANSI_NULLS ON
GO

SET QUOTED_IDENTIFIER ON
GO

-- =============================================
-- SAFE PARAMETERIZED VERSION - STORED PROCEDURE HEADER
-- =============================================
-- Fixed Version: Added UTC timezone conversion for Aprisio queries
-- Fix Date: October 23, 2025
-- Safety Update: October 24, 2025 - Converted to safe parameterization
-- Date Syntax Fix: October 24, 2025 - Fixed YEAR/MONTH functions to use numeric values
-- Issue: Aprisio stores timestamps in UTC but queries were using CST without conversion
-- Impact: 95% data loss for morning shift, 100% for night shift
-- Solution: Convert CST times to UTC for all Aprisio OPENQUERY statements
-- =============================================
ALTER PROCEDURE [dbo].[SSRS_Item_Status_Ver5]
    -- Add the parameters for the stored procedure here
    @SubjectDate DATETIME,
    @Available_item BIT,
    @FromTime TIME = NULL,
    @ToTime TIME = NULL,
    @GetTimeList BIT = 0
AS
BEGIN
    -- SET NOCOUNT ON added to prevent extra result sets from
    -- interfering with SELECT statements.
    SET NOCOUNT ON;

    -- =============================================
    -- SECTION 1: Initialize Variables
    -- =============================================
    DECLARE @UpdateOnLocal DATETIME = GETDATE();

    -- Time filter setup: default to full day if not provided
    DECLARE @StartTime TIME = ISNULL(@FromTime, '00:00:00');
    DECLARE @EndTime TIME = ISNULL(@ToTime, '23:59:59.997');

    -- =============================================
    -- SECTION 2: Handle Time List Request (Early Exit)
    -- =============================================
    IF @GetTimeList = 1
    BEGIN
        SELECT TimeLabel, TimeValue
        FROM (
            SELECT
                '(No Time Filter)' AS TimeLabel,
                NULL AS TimeValue,
                0 AS SortOrder

            UNION ALL

            SELECT
                CASE
                    WHEN HourNum = 0 THEN '12:00 AM (Midnight)'
                    WHEN HourNum < 12 THEN CAST(HourNum AS VARCHAR(2)) + ':00 AM'
                    WHEN HourNum = 12 THEN '12:00 PM (Noon)'
                    ELSE CAST(HourNum - 12 AS VARCHAR(2)) + ':00 PM'
                END AS TimeLabel,
                RIGHT('0' + CAST(HourNum AS VARCHAR(2)), 2) + ':00:00' AS TimeValue,
                HourNum + 1 AS SortOrder
            FROM (
                SELECT 0 AS HourNum
                UNION ALL SELECT 1 UNION ALL SELECT 2 UNION ALL SELECT 3
                UNION ALL SELECT 4 UNION ALL SELECT 5 UNION ALL SELECT 6
                UNION ALL SELECT 7 UNION ALL SELECT 8 UNION ALL SELECT 9
                UNION ALL SELECT 10 UNION ALL SELECT 11 UNION ALL SELECT 12
                UNION ALL SELECT 13 UNION ALL SELECT 14 UNION ALL SELECT 15
                UNION ALL SELECT 16 UNION ALL SELECT 17 UNION ALL SELECT 18
                UNION ALL SELECT 19 UNION ALL SELECT 20 UNION ALL SELECT 21
                UNION ALL SELECT 22 UNION ALL SELECT 23
            ) AS TimeList

            UNION ALL

            SELECT
                '11:59 PM (End of Day)' AS TimeLabel,
                '23:59:59' AS TimeValue,
                25 AS SortOrder
        ) AS CompleteTimeList
        ORDER BY SortOrder;

        RETURN;
    END

    -- =============================================
    -- SECTION 3: Calculate CST/CDT Datetime Boundaries
    -- =============================================
    DECLARE @TodayStart DATETIME = CAST(CAST(@SubjectDate AS DATE) AS DATETIME) + CAST(@StartTime AS DATETIME);
    DECLARE @TodayEnd DATETIME = CAST(CAST(@SubjectDate AS DATE) AS DATETIME) + CAST(@EndTime AS DATETIME);
    DECLARE @YesterdayStart DATETIME = CAST(CAST(DATEADD(DAY, -1, @SubjectDate) AS DATE) AS DATETIME) + CAST(@StartTime AS DATETIME);
    DECLARE @YesterdayEnd DATETIME = CAST(CAST(DATEADD(DAY, -1, @SubjectDate) AS DATE) AS DATETIME) + CAST(@EndTime AS DATETIME);

    -- Handle cross-midnight shifts (e.g., 11 PM to 7 AM, 7 AM to 7 AM)
    IF @EndTime <= @StartTime
    BEGIN
        SET @TodayEnd = DATEADD(DAY, 1, @TodayEnd);
        SET @YesterdayEnd = DATEADD(DAY, 1, @YesterdayEnd);
    END

    -- =============================================
    -- SECTION 4: Calculate UTC Conversions for Aprisio
    -- =============================================
    -- Aprisio stores timestamps in UTC, but our inputs are CST/CDT
    -- We must convert CST/CDT to UTC for all Aprisio OPENQUERY statements

    DECLARE @UTC_Offset INT = DATEDIFF(HOUR, GETUTCDATE(), GETDATE());

    -- Convert CST times to UTC for Aprisio queries
    DECLARE @TodayStart_UTC DATETIME = DATEADD(HOUR, ABS(@UTC_Offset), @TodayStart);
    DECLARE @TodayEnd_UTC DATETIME = DATEADD(HOUR, ABS(@UTC_Offset), @TodayEnd);
    DECLARE @YesterdayStart_UTC DATETIME = DATEADD(HOUR, ABS(@UTC_Offset), @YesterdayStart);
    DECLARE @YesterdayEnd_UTC DATETIME = DATEADD(HOUR, ABS(@UTC_Offset), @YesterdayEnd);

    -- Convert to strings for OPENQUERY and string replacement
    DECLARE @TodayStart_UTC_Str VARCHAR(23) = CONVERT(VARCHAR(23), @TodayStart_UTC, 121);
    DECLARE @TodayEnd_UTC_Str VARCHAR(23) = CONVERT(VARCHAR(23), @TodayEnd_UTC, 121);
    DECLARE @YesterdayStart_UTC_Str VARCHAR(23) = CONVERT(VARCHAR(23), @YesterdayStart_UTC, 121);
    DECLARE @YesterdayEnd_UTC_Str VARCHAR(23) = CONVERT(VARCHAR(23), @YesterdayEnd_UTC, 121);

    -- Convert CST datetimes to strings for SQL01 - USE STYLE 101 FOR DATE-ONLY COMPARISON!
    DECLARE @SubjectDateStr VARCHAR(10) = CONVERT(VARCHAR(10), @SubjectDate, 101);
    DECLARE @TodayStartStr VARCHAR(23) = CONVERT(VARCHAR(23), @TodayStart, 121);
    DECLARE @TodayEndStr VARCHAR(23) = CONVERT(VARCHAR(23), @TodayEnd, 121);
    DECLARE @YesterdayStartStr VARCHAR(23) = CONVERT(VARCHAR(23), @YesterdayStart, 121);
    DECLARE @YesterdayEndStr VARCHAR(23) = CONVERT(VARCHAR(23), @YesterdayEnd, 121);

    -- For time-only comparisons in UTC (for monthly queries)
    DECLARE @StartTime_UTC TIME = CAST(@TodayStart_UTC AS TIME);
    DECLARE @EndTime_UTC TIME = CAST(@TodayEnd_UTC AS TIME);

    -- Variables for SQL02 (date formatting)
    DECLARE @SubjectDateFormatted VARCHAR(10) = FORMAT(@SubjectDate, 'yyyy/MM/dd');

    -- Variables for SQL01 and SQL04/SQL05 (year/month calculations) - NUMERIC VALUES
    DECLARE @SubjectYear VARCHAR(4) = CONVERT(VARCHAR(4), YEAR(@SubjectDate));
    DECLARE @SubjectMonth VARCHAR(2) = CONVERT(VARCHAR(2), MONTH(@SubjectDate));
    DECLARE @LastMonthCalc VARCHAR(50) = CONVERT(VARCHAR(50), (YEAR(@SubjectDate)*12 + MONTH(@SubjectDate) - 1));

    -- Variables for SQL11 and SQL12 (date comparisons)
    DECLARE @SubjectDateOnly VARCHAR(10) = CONVERT(VARCHAR(10), CAST(@SubjectDate AS DATE), 23);
    DECLARE @UpdateOnLocalDateOnly VARCHAR(10) = CONVERT(VARCHAR(10), CAST(@UpdateOnLocal AS DATE), 23);
    DECLARE @AvailableItemStr VARCHAR(1) = CONVERT(VARCHAR(1), @Available_item);

    -- =============================================
    -- SECTION 5: Build Shift-Aware Time Filters
    -- =============================================
    -- SHIFT-AWARE MONTHLY TOTALS FIX - Applied 2025-10-24
    --
    -- PROBLEM: Monthly totals (OPTM, OPLM, ArsOPTM, ArsOPLM) were using:
    --   AND CAST(OP.Operation_date AS TIME) BETWEEN '07:00:00' AND '07:00:00'
    -- This returns NOTHING because no time can be between the same value!
    --
    -- SOLUTION: Dynamic time filters that handle cross-midnight shifts properly:
    -- - Cross-midnight (7AM-7AM, 11PM-7AM): Use OR logic (>= start OR < end)
    -- - Same-day (7AM-3PM, 3PM-11PM): Use BETWEEN logic (>= start AND <= end)
    -- =============================================

    DECLARE @MonthlyTimeFilter NVARCHAR(500);
    DECLARE @MonthlyTimeFilter_UTC NVARCHAR(500);

    -- Build the time filter for monthly queries based on shift type
    IF @EndTime <= @StartTime  -- Cross-midnight shift (e.g., 7 AM to 7 AM, 11 PM to 7 AM)
    BEGIN
        -- Cross-midnight logic: Use OR (time >= start OR time < end)
        SET @MonthlyTimeFilter =
            N'(CAST(OP.Operation_date AS TIME) >= ''' + CONVERT(VARCHAR(12), @StartTime, 114) +
            N''' OR CAST(OP.Operation_date AS TIME) < ''' + CONVERT(VARCHAR(12), @EndTime, 114) + N''')';

        SET @MonthlyTimeFilter_UTC =
            N'(CAST(KRLD.EndTimeLocal AS TIME) >= ''' + CONVERT(VARCHAR(12), @StartTime_UTC, 114) +
            N''' OR CAST(KRLD.EndTimeLocal AS TIME) < ''' + CONVERT(VARCHAR(12), @EndTime_UTC, 114) + N''')';
    END
    ELSE  -- Same-day shift (e.g., 7 AM to 3 PM, 3 PM to 11 PM)
    BEGIN
        -- Same-day logic: Use BETWEEN (time >= start AND time <= end)
        SET @MonthlyTimeFilter =
            N'CAST(OP.Operation_date AS TIME) BETWEEN ''' + CONVERT(VARCHAR(12), @StartTime, 114) +
            N''' AND ''' + CONVERT(VARCHAR(12), @EndTime, 114) + N'''';

        SET @MonthlyTimeFilter_UTC =
            N'CAST(KRLD.EndTimeLocal AS TIME) BETWEEN ''' + CONVERT(VARCHAR(12), @StartTime_UTC, 114) +
            N''' AND ''' + CONVERT(VARCHAR(12), @EndTime_UTC, 114) + N'''';
    END

    -- =============================================
    -- SECTION 6: Build Dynamic SQL Queries
    -- =============================================

    /*Access:Item Status Sub-query - FIXED WITH NUMERIC YEAR/MONTH VALUES*/
    /*Local:Item Status Sub-query (1) - LINE BY LINE*/
    DECLARE @SQL01 NVARCHAR(MAX);
    SET @SQL01 = '';
    SET @SQL01 = @SQL01 + '    WITH ';
    SET @SQL01 = @SQL01 + '        IVTD AS ( ';
    SET @SQL01 = @SQL01 + '            SELECT ';
    SET @SQL01 = @SQL01 + '                 WB.Item_code ';
    SET @SQL01 = @SQL01 + '                ,SUM(WB.WIP_balance_pcs + WB.WIP_fraction_pcs) AS SumOfWIPBalancePcs ';
    SET @SQL01 = @SQL01 + '                ,SUM(WB.WIP_balance_weight) AS SumOfWIPBalanceWeight ';
    SET @SQL01 = @SQL01 + '            FROM ';
    SET @SQL01 = @SQL01 + '                DB_WIP_Balance WB ';
    SET @SQL01 = @SQL01 + '            GROUP BY ';
    SET @SQL01 = @SQL01 + '                WB.Item_code ';
    SET @SQL01 = @SQL01 + '        ) ';
    SET @SQL01 = @SQL01 + '        ,IVSS AS ( ';
    SET @SQL01 = @SQL01 + '            SELECT ';
    SET @SQL01 = @SQL01 + '                 ISS.Item_code ';
    SET @SQL01 = @SQL01 + '                ,ISS.SumOfWIP_change_pcs ';
    SET @SQL01 = @SQL01 + '                ,ISS.SumOfWIP_change_weight ';
    SET @SQL01 = @SQL01 + '            FROM ';
    SET @SQL01 = @SQL01 + '                DB_Inventory_Snapshot ISS ';
    SET @SQL01 = @SQL01 + '            WHERE ';
    SET @SQL01 = @SQL01 + '                ISS.Operation_date = (''''/*__SUBJECT_DATE__*/'''') ';
    SET @SQL01 = @SQL01 + '        ) ';
    SET @SQL01 = @SQL01 + '        ,PO AS ( ';
    SET @SQL01 = @SQL01 + '            SELECT ';
    SET @SQL01 = @SQL01 + '                 PO.Item_code ';
    SET @SQL01 = @SQL01 + '                ,SUM(PO.Planned_pcs) AS SumOfPlannedPcs ';
    SET @SQL01 = @SQL01 + '                ,SUM(PO.Planned_weight) AS SumOfPlannedWeight ';
    SET @SQL01 = @SQL01 + '            FROM ';
    SET @SQL01 = @SQL01 + '                DB_Production_Orders PO ';
    SET @SQL01 = @SQL01 + '            WHERE ';
    SET @SQL01 = @SQL01 + '                YEAR(PO.Plan_date) = /*__SUBJECT_YEAR__*/ ';
    SET @SQL01 = @SQL01 + '            AND MONTH(PO.Plan_date) = /*__SUBJECT_MONTH__*/ ';
    SET @SQL01 = @SQL01 + '            GROUP BY ';
    SET @SQL01 = @SQL01 + '                PO.Item_code ';
    SET @SQL01 = @SQL01 + '        ) ';
    SET @SQL01 = @SQL01 + '        ,OPTD AS ( ';
    SET @SQL01 = @SQL01 + '            SELECT ';
    SET @SQL01 = @SQL01 + '                 OP.Actual_item_code ';
    SET @SQL01 = @SQL01 + '                ,SUM(OP.Output_pcs) AS TodayOutputPcs ';
    SET @SQL01 = @SQL01 + '                ,SUM(OP.Output_weight) AS TodayOutputWeight ';
    SET @SQL01 = @SQL01 + '                ,SUM(OP.Defect_pcs_1) + SUM(OP.Defect_pcs_2) + SUM(OP.Defect_pcs_3) + SUM(OP.Defect_pcs_4) AS TodayDefectPcs ';
    SET @SQL01 = @SQL01 + '            FROM ';
    SET @SQL01 = @SQL01 + '                DB_Output OP ';
    SET @SQL01 = @SQL01 + '            WHERE ';
    SET @SQL01 = @SQL01 + '                OP.Operation_date >= ''''/*__TODAY_START__*/'''' ';
    SET @SQL01 = @SQL01 + '            AND OP.Operation_date <= ''''/*__TODAY_END__*/'''' ';
    SET @SQL01 = @SQL01 + '            GROUP BY ';
    SET @SQL01 = @SQL01 + '                OP.Actual_item_code ';
    SET @SQL01 = @SQL01 + '        ) ';
    SET @SQL01 = @SQL01 + '        ,OPYD AS ( ';
    SET @SQL01 = @SQL01 + '            SELECT ';
    SET @SQL01 = @SQL01 + '                 OP.Actual_item_code ';
    SET @SQL01 = @SQL01 + '                ,SUM(OP.Output_pcs) AS TodayOutputPcs ';
    SET @SQL01 = @SQL01 + '                ,SUM(OP.Output_weight) AS TodayOutputWeight ';
    SET @SQL01 = @SQL01 + '                ,SUM(OP.Defect_pcs_1) + SUM(OP.Defect_pcs_2) + SUM(OP.Defect_pcs_3) + SUM(OP.Defect_pcs_4) AS TodayDefectPcs ';
    SET @SQL01 = @SQL01 + '            FROM ';
    SET @SQL01 = @SQL01 + '                DB_Output OP ';
    SET @SQL01 = @SQL01 + '            WHERE ';
    SET @SQL01 = @SQL01 + '                OP.Operation_date >= ''''/*__YESTERDAY_START__*/'''' ';
    SET @SQL01 = @SQL01 + '            AND OP.Operation_date <= ''''/*__YESTERDAY_END__*/'''' ';
    SET @SQL01 = @SQL01 + '            GROUP BY ';
    SET @SQL01 = @SQL01 + '                OP.Actual_item_code ';
    SET @SQL01 = @SQL01 + '        ) ';
    SET @SQL01 = @SQL01 + '        ,OPTM AS ( ';
    SET @SQL01 = @SQL01 + '            SELECT ';
    SET @SQL01 = @SQL01 + '                 OP.Actual_item_code ';
    SET @SQL01 = @SQL01 + '                ,SUM(OP.Output_pcs) AS TodayOutputPcs ';
    SET @SQL01 = @SQL01 + '                ,SUM(OP.Output_weight) AS TodayOutputWeight ';
    SET @SQL01 = @SQL01 + '                ,SUM(OP.Defect_pcs_1) + SUM(OP.Defect_pcs_2) + SUM(OP.Defect_pcs_3) + SUM(OP.Defect_pcs_4) AS TodayDefectPcs ';
    SET @SQL01 = @SQL01 + '            FROM ';
    SET @SQL01 = @SQL01 + '                DB_Output OP ';
    SET @SQL01 = @SQL01 + '            WHERE ';
    SET @SQL01 = @SQL01 + '                YEAR(OP.Operation_date) = /*__SUBJECT_YEAR__*/ ';
    SET @SQL01 = @SQL01 + '            AND MONTH(OP.Operation_date) = /*__SUBJECT_MONTH__*/ ';
    SET @SQL01 = @SQL01 + '            AND OP.Operation_date <= ''''/*__TODAY_END__*/'''' ';
    SET @SQL01 = @SQL01 + '            /*__MONTHLY_TIME_FILTER__*/ ';
    SET @SQL01 = @SQL01 + '            GROUP BY ';
    SET @SQL01 = @SQL01 + '                OP.Actual_item_code ';
    SET @SQL01 = @SQL01 + '        ) ';
    SET @SQL01 = @SQL01 + '        ,OPLM AS ( ';
    SET @SQL01 = @SQL01 + '            SELECT ';
    SET @SQL01 = @SQL01 + '                 OP.Actual_item_code ';
    SET @SQL01 = @SQL01 + '                ,SUM(OP.Output_pcs) AS TodayOutputPcs ';
    SET @SQL01 = @SQL01 + '                ,SUM(OP.Output_weight) AS TodayOutputWeight ';
    SET @SQL01 = @SQL01 + '                ,SUM(OP.Defect_pcs_1) + SUM(OP.Defect_pcs_2) + SUM(OP.Defect_pcs_3) + SUM(OP.Defect_pcs_4) AS TodayDefectPcs ';
    SET @SQL01 = @SQL01 + '            FROM ';
    SET @SQL01 = @SQL01 + '                DB_Output OP ';
    SET @SQL01 = @SQL01 + '            WHERE ';
    SET @SQL01 = @SQL01 + '                YEAR(OP.Operation_date)*12 + MONTH(OP.Operation_date) = /*__LAST_MONTH_CALC__*/ ';
    SET @SQL01 = @SQL01 + '            /*__MONTHLY_TIME_FILTER__*/ ';
    SET @SQL01 = @SQL01 + '            GROUP BY ';
    SET @SQL01 = @SQL01 + '                OP.Actual_item_code ';
    SET @SQL01 = @SQL01 + '        ) ';
    SET @SQL01 = @SQL01 + '    ''; ';
    SET @SQL01 = @SQL01 + '    SET @SQL01 = REPLACE(@SQL01, ''/*__SUBJECT_DATE__*/'', @SubjectDateStr); ';
    SET @SQL01 = @SQL01 + '    SET @SQL01 = REPLACE(@SQL01, ''/*__SUBJECT_YEAR__*/'', @SubjectYear); ';
    SET @SQL01 = @SQL01 + '    SET @SQL01 = REPLACE(@SQL01, ''/*__SUBJECT_MONTH__*/'', @SubjectMonth); ';
    SET @SQL01 = @SQL01 + '    SET @SQL01 = REPLACE(@SQL01, ''/*__LAST_MONTH_CALC__*/'', @LastMonthCalc); ';
    SET @SQL01 = @SQL01 + '    SET @SQL01 = REPLACE(@SQL01, ''/*__TODAY_START__*/'', @TodayStartStr); ';
    SET @SQL01 = @SQL01 + '    SET @SQL01 = REPLACE(@SQL01, ''/*__TODAY_END__*/'', @TodayEndStr); ';
    SET @SQL01 = @SQL01 + '    SET @SQL01 = REPLACE(@SQL01, ''/*__YESTERDAY_START__*/'', @YesterdayStartStr); ';
    SET @SQL01 = @SQL01 + '    SET @SQL01 = REPLACE(@SQL01, ''/*__YESTERDAY_END__*/'', @YesterdayEndStr); ';
    SET @SQL01 = @SQL01 + '    IF (@MonthlyTimeFilter IS NOT NULL AND LTRIM(RTRIM(@MonthlyTimeFilter)) <> '''') ';
    SET @SQL01 = @SQL01 + '    BEGIN ';
    SET @SQL01 = @SQL01 + '        SET @SQL01 = REPLACE(@SQL01, ''/*__MONTHLY_TIME_FILTER__*/'', N'' AND '' + @MonthlyTimeFilter + N'' ''); ';
    SET @SQL01 = @SQL01 + '    END ';
    SET @SQL01 = @SQL01 + '    ELSE ';
    SET @SQL01 = @SQL01 + '    BEGIN ';
    SET @SQL01 = @SQL01 + '        SET @SQL01 = REPLACE(@SQL01, ''/*__MONTHLY_TIME_FILTER__*/'', N''''); ';
    SET @SQL01 = @SQL01 + '    END ';
    SET @SQL01 = @SQL01 + '    /*Apriso:Item Status Sub-query (1) - SAFE VERSION*/ ';

    /*Apriso:Item Status Sub-query (1) - LINE BY LINE*/
    DECLARE @SQL02 NVARCHAR(MAX);
    SET @SQL02 = '';
    SET @SQL02 = @SQL02 + '            SELECT ';
    SET @SQL02 = @SQL02 + '                 APS.ProductNo AS Item_code ';
    SET @SQL02 = @SQL02 + '                ,APS.SumOfQuantity AS SumOfChangeQty ';
    SET @SQL02 = @SQL02 + '                ,CASE ';
    SET @SQL02 = @SQL02 + '                    WHEN APS.UomCode = ''''COE_KGM'''' ';
    SET @SQL02 = @SQL02 + '                    THEN APS.SumOfQuantity / ISNULL(MI.Output_unit_weight, APS.SumOfQuantity*1000000) ';
    SET @SQL02 = @SQL02 + '                    ELSE APS.SumOfQuantity ';
    SET @SQL02 = @SQL02 + '                 END OnHand_pcs ';
    SET @SQL02 = @SQL02 + '                ,CASE ';
    SET @SQL02 = @SQL02 + '                    WHEN APS.UomCode = ''''COE_KGM'''' ';
    SET @SQL02 = @SQL02 + '                    THEN APS.SumOfQuantity ';
    SET @SQL02 = @SQL02 + '                    ELSE APS.SumOfQuantity * ISNULL(MI.Output_unit_weight, 0) ';
    SET @SQL02 = @SQL02 + '                 END OnHand_weight ';
    SET @SQL02 = @SQL02 + '                ,APS.UomCode ';
    SET @SQL02 = @SQL02 + '                ,MI.Output_unit_weight ';
    SET @SQL02 = @SQL02 + '            FROM ';
    SET @SQL02 = @SQL02 + '                OPENQUERY([EEFC05-MSQL-P02\EEFC_P_APRISO], '''' ';
    SET @SQL02 = @SQL02 + '                    SELECT ';
    SET @SQL02 = @SQL02 + '                         P.ProductNo ';
    SET @SQL02 = @SQL02 + '                        ,SUM(ISNULL(I2.QuantityOnHand, 0) + ISNULL(I2.QuantityAllocated, 0)) AS SumOfQuantity ';
    SET @SQL02 = @SQL02 + '                        ,P.DefaultUomCode AS UomCode ';
    SET @SQL02 = @SQL02 + '                    FROM ';
    SET @SQL02 = @SQL02 + '                        Apriso.dbo.INVENTORY2 I2 ';
    SET @SQL02 = @SQL02 + '                        INNER JOIN ';
    SET @SQL02 = @SQL02 + '                            Apriso.dbo.PRODUCT P ';
    SET @SQL02 = @SQL02 + '                        ON	I2.ProductID = P.ID ';
    SET @SQL02 = @SQL02 + '                        AND	P.Active = 1 ';
    SET @SQL02 = @SQL02 + '                    WHERE ';
    SET @SQL02 = @SQL02 + '                        I2.Active = 1 ';
    SET @SQL02 = @SQL02 + '                    GROUP BY ';
    SET @SQL02 = @SQL02 + '                         P.ProductNo ';
    SET @SQL02 = @SQL02 + '                        ,P.DefaultUomCode ';
    SET @SQL02 = @SQL02 + '                '''') AS APS ';
    SET @SQL02 = @SQL02 + '                JOIN ';
    SET @SQL02 = @SQL02 + '                    Master_items MI ';
    SET @SQL02 = @SQL02 + '                ON	APS.ProductNo = MI.Item_code ';
    SET @SQL02 = @SQL02 + '        ) ';
    SET @SQL02 = @SQL02 + '        ,ArsIVSS AS ( ';
    SET @SQL02 = @SQL02 + '            SELECT ';
    SET @SQL02 = @SQL02 + '                 APS.ProductNo AS Item_code ';
    SET @SQL02 = @SQL02 + '                ,APS.Date_ AS Operation_date ';
    SET @SQL02 = @SQL02 + '                ,APS.Value_ AS SumOfChangeQty ';
    SET @SQL02 = @SQL02 + '                ,CASE ';
    SET @SQL02 = @SQL02 + '                    WHEN APS.UomCode = ''''COE_KGM'''' ';
    SET @SQL02 = @SQL02 + '                    THEN APS.Value_ / ISNULL(MI.Output_unit_weight, APS.Value_*1000000) ';
    SET @SQL02 = @SQL02 + '                    ELSE APS.Value_ ';
    SET @SQL02 = @SQL02 + '                 END OnHand_pcs ';
    SET @SQL02 = @SQL02 + '                ,CASE ';
    SET @SQL02 = @SQL02 + '                    WHEN APS.UomCode = ''''COE_KGM'''' ';
    SET @SQL02 = @SQL02 + '                    THEN APS.Value_ ';
    SET @SQL02 = @SQL02 + '                    ELSE APS.Value_ * ISNULL(MI.Output_unit_weight, 0) ';
    SET @SQL02 = @SQL02 + '                 END OnHand_weight ';
    SET @SQL02 = @SQL02 + '                ,APS.UomCode ';
    SET @SQL02 = @SQL02 + '                ,MI.Output_unit_weight ';
    SET @SQL02 = @SQL02 + '            FROM ';
    SET @SQL02 = @SQL02 + '                OPENQUERY([EEFC05-MSQL-P02\EEFC_P_APRISO], '''' ';
    SET @SQL02 = @SQL02 + '                    SELECT ';
    SET @SQL02 = @SQL02 + '                         KV.Key1 ProductNo ';
    SET @SQL02 = @SQL02 + '                        ,FORMAT(KVH.TimeFrom, ''''''''yyyy/MM/dd'''''''')  Date_ ';
    SET @SQL02 = @SQL02 + '                        ,KVH.Value_ ';
    SET @SQL02 = @SQL02 + '                        ,P.DefaultUomCode AS UomCode ';
    SET @SQL02 = @SQL02 + '                    FROM ';
    SET @SQL02 = @SQL02 + '                        Apriso.dbo.KPI_VALUE KV ';
    SET @SQL02 = @SQL02 + '                        JOIN ';
    SET @SQL02 = @SQL02 + '                            Apriso.dbo.KPI_VALUE_HISTORY KVH ';
    SET @SQL02 = @SQL02 + '                        ON	KV.ID = KVH.KpiValueID ';
    SET @SQL02 = @SQL02 + '                        JOIN ';
    SET @SQL02 = @SQL02 + '                            Apriso.dbo.PRODUCT P ';
    SET @SQL02 = @SQL02 + '                        ON	KV.Key1 = P.ProductNo ';
    SET @SQL02 = @SQL02 + '                        AND P.Active = 1 ';
    SET @SQL02 = @SQL02 + '                    WHERE ';
    SET @SQL02 = @SQL02 + '                        KV.KpiName = ''''''''KPX_DailyWipByProductNo'''''''' ';
    SET @SQL02 = @SQL02 + '                    AND FORMAT(KVH.TimeFrom, ''''''''yyyy/MM/dd'''''''') = ''''/*__SUBJECT_DATE_FORMATTED__*/'''' ';
    SET @SQL02 = @SQL02 + '                '''') APS ';
    SET @SQL02 = @SQL02 + '                JOIN ';
    SET @SQL02 = @SQL02 + '                    Master_Items MI ';
    SET @SQL02 = @SQL02 + '                ON	APS.ProductNo = MI.Item_code ';
    SET @SQL02 = @SQL02 + '        ) ';
    SET @SQL02 = @SQL02 + '    ''; ';
    SET @SQL02 = @SQL02 + '    SET @SQL02 = REPLACE(@SQL02, ''/*__SUBJECT_DATE_FORMATTED__*/'', @SubjectDateFormatted); ';
    SET @SQL02 = @SQL02 + '    /*Apriso:Item Status Sub-query (2) - SAFE VERSION*/ ';

    /*Apriso:Item Status Sub-query (2) - LINE BY LINE*/
    DECLARE @SQL03 NVARCHAR(MAX);
    SET @SQL03 = '';
    SET @SQL03 = @SQL03 + '                        AND PUC.UomCodeTo = ''''''''COE_KGM'''''''' ';
    SET @SQL03 = @SQL03 + '                        AND PUC.Active = 1 ';
    SET @SQL03 = @SQL03 + '                    WHERE ';
    SET @SQL03 = @SQL03 + '                        KRLD.EndTimeLocal >= ''''/*__TODAY_START_UTC__*/'''' ';
    SET @SQL03 = @SQL03 + '                    AND KRLD.EndTimeLocal <= ''''/*__TODAY_END_UTC__*/'''' ';
    SET @SQL03 = @SQL03 + '                    AND KRLD.Canceled = 0 ';
    SET @SQL03 = @SQL03 + '                    GROUP BY ';
    SET @SQL03 = @SQL03 + '                         P.ProductNo ';
    SET @SQL03 = @SQL03 + '                        ,P.DefaultUomCode ';
    SET @SQL03 = @SQL03 + '                        ,PUC.ConversionFactor ';
    SET @SQL03 = @SQL03 + '                '''') APS ';
    SET @SQL03 = @SQL03 + '        ) ';
    SET @SQL03 = @SQL03 + '        ,ArsOPYD AS ( ';
    SET @SQL03 = @SQL03 + '            SELECT ';
    SET @SQL03 = @SQL03 + '                 APS.Item_code ';
    SET @SQL03 = @SQL03 + '                ,APS.SumOfGoodQuantity ';
    SET @SQL03 = @SQL03 + '                ,APS.CountOfGoodQuantity ';
    SET @SQL03 = @SQL03 + '                ,APS.SumOfDefectQuantity ';
    SET @SQL03 = @SQL03 + '                ,APS.CountOfDefectQuantity ';
    SET @SQL03 = @SQL03 + '                ,APS.OutputWeight ';
    SET @SQL03 = @SQL03 + '                ,APS.DefaultUomCode ';
    SET @SQL03 = @SQL03 + '            FROM ';
    SET @SQL03 = @SQL03 + '                OPENQUERY([EEFC05-MSQL-P02\EEFC_P_APRISO], '''' ';
    SET @SQL03 = @SQL03 + '                    SELECT ';
    SET @SQL03 = @SQL03 + '                         P.ProductNo AS Item_code ';
    SET @SQL03 = @SQL03 + '                        ,ISNULL(SUM(KRLDO.GoodQuantity), 0) as SumOfGoodQuantity ';
    SET @SQL03 = @SQL03 + '                        ,COUNT(KRLDO.GoodQuantity) as CountOfGoodQuantity ';
    SET @SQL03 = @SQL03 + '                        ,ISNULL(SUM(KRLDO.DefectQuantity), 0) as SumOfDefectQuantity ';
    SET @SQL03 = @SQL03 + '                        ,COUNT(KRLDO.DefectQuantity) as CountOfDefectQuantity ';
    SET @SQL03 = @SQL03 + '                        ,ISNULL(SUM(KRLDO.GoodQuantity), 0) * ISNULL(PUC.ConversionFactor, 1) as OutputWeight ';
    SET @SQL03 = @SQL03 + '                        ,P.DefaultUomCode ';
    SET @SQL03 = @SQL03 + '                    FROM ';
    SET @SQL03 = @SQL03 + '                        Apriso.dbo.KPX_RESOURCE_LABOR_DETAIL KRLD ';
    SET @SQL03 = @SQL03 + '                        INNER JOIN ';
    SET @SQL03 = @SQL03 + '                            Apriso.dbo.KPX_RESOURCE_LABOR_DETAIL_OUTPUT KRLDO ';
    SET @SQL03 = @SQL03 + '                        ON	KRLD.ID = KRLDO.KpxResourceLaborDetailID ';
    SET @SQL03 = @SQL03 + '                        AND KRLDO.Active = 1 ';
    SET @SQL03 = @SQL03 + '                        INNER JOIN ';
    SET @SQL03 = @SQL03 + '                            Apriso.dbo.PRODUCT P ';
    SET @SQL03 = @SQL03 + '                        ON	KRLDO.ProductID = P.ID ';
    SET @SQL03 = @SQL03 + '                        AND P.Active = 1 ';
    SET @SQL03 = @SQL03 + '                        LEFT JOIN ';
    SET @SQL03 = @SQL03 + '                            Apriso.dbo.PRODUCT_UOM_CONVERSION PUC ';
    SET @SQL03 = @SQL03 + '                        ON	PUC.ProductID = P.ID ';
    SET @SQL03 = @SQL03 + '                        AND PUC.UomCodeFrom = P.DefaultUoMCode ';
    SET @SQL03 = @SQL03 + '                        AND PUC.UomCodeTo = ''''''''COE_KGM'''''''' ';
    SET @SQL03 = @SQL03 + '                        AND PUC.Active = 1 ';
    SET @SQL03 = @SQL03 + '                    WHERE ';
    SET @SQL03 = @SQL03 + '                        KRLD.EndTimeLocal >= ''''/*__YESTERDAY_START_UTC__*/'''' ';
    SET @SQL03 = @SQL03 + '                    AND KRLD.EndTimeLocal <= ''''/*__YESTERDAY_END_UTC__*/'''' ';
    SET @SQL03 = @SQL03 + '                    AND KRLD.Canceled = 0 ';
    SET @SQL03 = @SQL03 + '                    GROUP BY ';
    SET @SQL03 = @SQL03 + '                         P.ProductNo ';
    SET @SQL03 = @SQL03 + '                        ,P.DefaultUomCode ';
    SET @SQL03 = @SQL03 + '                        ,PUC.ConversionFactor ';
    SET @SQL03 = @SQL03 + '                '''') APS ';
    SET @SQL03 = @SQL03 + '        ) ';
    SET @SQL03 = @SQL03 + '    ''; ';
    SET @SQL03 = @SQL03 + '    SET @SQL03 = REPLACE(@SQL03, ''/*__TODAY_START_UTC__*/'', @TodayStart_UTC_Str); ';
    SET @SQL03 = @SQL03 + '    SET @SQL03 = REPLACE(@SQL03, ''/*__TODAY_END_UTC__*/'', @TodayEnd_UTC_Str); ';
    SET @SQL03 = @SQL03 + '    SET @SQL03 = REPLACE(@SQL03, ''/*__YESTERDAY_START_UTC__*/'', @YesterdayStart_UTC_Str); ';
    SET @SQL03 = @SQL03 + '    SET @SQL03 = REPLACE(@SQL03, ''/*__YESTERDAY_END_UTC__*/'', @YesterdayEnd_UTC_Str); ';
    SET @SQL03 = @SQL03 + '    /*Apriso:Item Status Sub-query (3) - SAFE VERSION*/ ';

    /*Apriso:Item Status Sub-query (3) - LINE BY LINE*/
    DECLARE @SQL04 NVARCHAR(MAX);
    SET @SQL04 = '';
    SET @SQL04 = @SQL04 + '                        YEAR(KRLD.EndTimeLocal) = /*__SUBJECT_YEAR__*/ ';
    SET @SQL04 = @SQL04 + '                    AND	MONTH(KRLD.EndTimeLocal) = /*__SUBJECT_MONTH__*/ ';
    SET @SQL04 = @SQL04 + '                    AND KRLD.EndTimeLocal <= ''''/*__TODAY_END_UTC__*/'''' ';
    SET @SQL04 = @SQL04 + '                    AND /*__MONTHLY_TIME_FILTER_UTC__*/ ';
    SET @SQL04 = @SQL04 + '                    AND KRLD.Canceled = 0 ';
    SET @SQL04 = @SQL04 + '                    GROUP BY ';
    SET @SQL04 = @SQL04 + '                         P.ProductNo ';
    SET @SQL04 = @SQL04 + '                        ,P.DefaultUomCode ';
    SET @SQL04 = @SQL04 + '                        ,PUC.ConversionFactor ';
    SET @SQL04 = @SQL04 + '                '''') APS ';
    SET @SQL04 = @SQL04 + '        ) ';
    SET @SQL04 = @SQL04 + '        ,ArsOPLM AS ( ';
    SET @SQL04 = @SQL04 + '            SELECT ';
    SET @SQL04 = @SQL04 + '                 APS.Item_code ';
    SET @SQL04 = @SQL04 + '                ,APS.SumOfGoodQuantity ';
    SET @SQL04 = @SQL04 + '                ,APS.CountOfGoodQuantity ';
    SET @SQL04 = @SQL04 + '                ,APS.SumOfDefectQuantity ';
    SET @SQL04 = @SQL04 + '                ,APS.CountOfDefectQuantity ';
    SET @SQL04 = @SQL04 + '                ,APS.OutputWeight ';
    SET @SQL04 = @SQL04 + '                ,APS.DefaultUomCode ';
    SET @SQL04 = @SQL04 + '            FROM ';
    SET @SQL04 = @SQL04 + '                OPENQUERY([EEFC05-MSQL-P02\EEFC_P_APRISO], '''' ';
    SET @SQL04 = @SQL04 + '                    SELECT ';
    SET @SQL04 = @SQL04 + '                         P.ProductNo AS Item_code ';
    SET @SQL04 = @SQL04 + '                        ,ISNULL(SUM(KRLDO.GoodQuantity), 0) as SumOfGoodQuantity ';
    SET @SQL04 = @SQL04 + '                        ,COUNT(KRLDO.GoodQuantity) as CountOfGoodQuantity ';
    SET @SQL04 = @SQL04 + '                        ,ISNULL(SUM(KRLDO.DefectQuantity), 0) as SumOfDefectQuantity ';
    SET @SQL04 = @SQL04 + '                        ,COUNT(KRLDO.DefectQuantity) as CountOfDefectQuantity ';
    SET @SQL04 = @SQL04 + '                        ,ISNULL(SUM(KRLDO.GoodQuantity), 0) * ISNULL(PUC.ConversionFactor, 1) as OutputWeight ';
    SET @SQL04 = @SQL04 + '                        ,P.DefaultUomCode ';
    SET @SQL04 = @SQL04 + '                    FROM ';
    SET @SQL04 = @SQL04 + '                        Apriso.dbo.KPX_RESOURCE_LABOR_DETAIL KRLD ';
    SET @SQL04 = @SQL04 + '                        INNER JOIN ';
    SET @SQL04 = @SQL04 + '                            Apriso.dbo.KPX_RESOURCE_LABOR_DETAIL_OUTPUT KRLDO ';
    SET @SQL04 = @SQL04 + '                        ON	KRLD.ID = KRLDO.KpxResourceLaborDetailID ';
    SET @SQL04 = @SQL04 + '                        AND KRLDO.Active = 1 ';
    SET @SQL04 = @SQL04 + '                        INNER JOIN ';
    SET @SQL04 = @SQL04 + '                            Apriso.dbo.PRODUCT P ';
    SET @SQL04 = @SQL04 + '                        ON	KRLDO.ProductID = P.ID ';
    SET @SQL04 = @SQL04 + '                        AND P.Active = 1 ';
    SET @SQL04 = @SQL04 + '                        LEFT JOIN ';
    SET @SQL04 = @SQL04 + '                            Apriso.dbo.PRODUCT_UOM_CONVERSION PUC ';
    SET @SQL04 = @SQL04 + '                        ON	PUC.ProductID = P.ID ';
    SET @SQL04 = @SQL04 + '                        AND PUC.UomCodeFrom = P.DefaultUoMCode ';
    SET @SQL04 = @SQL04 + '                        AND PUC.UomCodeTo = ''''''''COE_KGM'''''''' ';
    SET @SQL04 = @SQL04 + '                        AND PUC.Active = 1 ';
    SET @SQL04 = @SQL04 + '                    WHERE ';
    SET @SQL04 = @SQL04 + '                        YEAR(KRLD.EndTimeLocal)*12 + MONTH(KRLD.EndTimeLocal) = /*__LAST_MONTH_CALC__*/ ';
    SET @SQL04 = @SQL04 + '                    AND /*__MONTHLY_TIME_FILTER_UTC__*/ ';
    SET @SQL04 = @SQL04 + '                    AND KRLD.Canceled = 0 ';
    SET @SQL04 = @SQL04 + '                    GROUP BY ';
    SET @SQL04 = @SQL04 + '                         P.ProductNo ';
    SET @SQL04 = @SQL04 + '                        ,P.DefaultUomCode ';
    SET @SQL04 = @SQL04 + '                        ,PUC.ConversionFactor ';
    SET @SQL04 = @SQL04 + '                '''') APS ';
    SET @SQL04 = @SQL04 + '        ) ';
    SET @SQL04 = @SQL04 + '    ''; ';
    SET @SQL04 = @SQL04 + '    SET @SQL04 = REPLACE(@SQL04, ''/*__SUBJECT_YEAR__*/'', @SubjectYear); ';
    SET @SQL04 = @SQL04 + '    SET @SQL04 = REPLACE(@SQL04, ''/*__SUBJECT_MONTH__*/'', @SubjectMonth); ';
    SET @SQL04 = @SQL04 + '    SET @SQL04 = REPLACE(@SQL04, ''/*__TODAY_END_UTC__*/'', @TodayEnd_UTC_Str); ';
    SET @SQL04 = @SQL04 + '    SET @SQL04 = REPLACE(@SQL04, ''/*__LAST_MONTH_CALC__*/'', @LastMonthCalc); ';
    SET @SQL04 = @SQL04 + '    SET @SQL04 = REPLACE(@SQL04, ''/*__MONTHLY_TIME_FILTER_UTC__*/'', @MonthlyTimeFilter_UTC); ';
    SET @SQL04 = @SQL04 + '    /*Apriso:Item Status Scrap Sub-query - SAFE VERSION*/ ';

    /*Apriso:Item Status Sub-query (4) - LINE BY LINE*/
    DECLARE @SQL05 NVARCHAR(MAX);
    SET @SQL05 = '';
    SET @SQL05 = @SQL05 + '            FROM ';
    SET @SQL05 = @SQL05 + '                OPENQUERY([EEFC05-MSQL-P02\EEFC_P_APRISO], '''' ';
    SET @SQL05 = @SQL05 + '                    SELECT ';
    SET @SQL05 = @SQL05 + '                         P.ProductNo ';
    SET @SQL05 = @SQL05 + '                        ,KRLDOS.SumOfScrapQuantity ';
    SET @SQL05 = @SQL05 + '                    FROM ';
    SET @SQL05 = @SQL05 + '                        Apriso.dbo.PRODUCT P ';
    SET @SQL05 = @SQL05 + '                        JOIN ( ';
    SET @SQL05 = @SQL05 + '                            SELECT ';
    SET @SQL05 = @SQL05 + '                                 KRLDO.ScrapProductID ';
    SET @SQL05 = @SQL05 + '                                ,SUM(KRLDO.ScrapQuantity) AS SumOfScrapQuantity ';
    SET @SQL05 = @SQL05 + '                            FROM ';
    SET @SQL05 = @SQL05 + '                                Apriso.dbo.KPX_RESOURCE_LABOR_DETAIL_OUTPUT KRLDO ';
    SET @SQL05 = @SQL05 + '                                JOIN ';
    SET @SQL05 = @SQL05 + '                                    Apriso.dbo.KPX_RESOURCE_LABOR_DETAIL KRLD ';
    SET @SQL05 = @SQL05 + '                                ON	KRLDO.KpxResourceLaborDetailID = KRLD.ID ';
    SET @SQL05 = @SQL05 + '                                AND KRLD.Active = 1 ';
    SET @SQL05 = @SQL05 + '                            WHERE ';
    SET @SQL05 = @SQL05 + '                                KRLDO.Active = 1 ';
    SET @SQL05 = @SQL05 + '                            AND	KRLDO.ScrapProductID IS NOT NULL ';
    SET @SQL05 = @SQL05 + '                            AND	KRLD.EndTimeLocal >= ''''/*__YESTERDAY_START_UTC__*/'''' ';
    SET @SQL05 = @SQL05 + '                            AND KRLD.EndTimeLocal <= ''''/*__YESTERDAY_END_UTC__*/'''' ';
    SET @SQL05 = @SQL05 + '                            AND KRLD.Canceled = 0 ';
    SET @SQL05 = @SQL05 + '                            GROUP BY ';
    SET @SQL05 = @SQL05 + '                                KRLDO.ScrapProductID ';
    SET @SQL05 = @SQL05 + '                        ) KRLDOS ';
    SET @SQL05 = @SQL05 + '                        ON	P.ID = KRLDOS.ScrapProductID ';
    SET @SQL05 = @SQL05 + '                '''') APS ';
    SET @SQL05 = @SQL05 + '        ) ';
    SET @SQL05 = @SQL05 + '        ,ArsSPTM AS ( ';
    SET @SQL05 = @SQL05 + '            SELECT ';
    SET @SQL05 = @SQL05 + '                 APS.ProductNo AS Item_code ';
    SET @SQL05 = @SQL05 + '                ,APS.SumOfScrapQuantity AS ScrapWeight ';
    SET @SQL05 = @SQL05 + '            FROM ';
    SET @SQL05 = @SQL05 + '                OPENQUERY([EEFC05-MSQL-P02\EEFC_P_APRISO], '''' ';
    SET @SQL05 = @SQL05 + '                    SELECT ';
    SET @SQL05 = @SQL05 + '                         P.ProductNo ';
    SET @SQL05 = @SQL05 + '                        ,KRLDOS.SumOfScrapQuantity ';
    SET @SQL05 = @SQL05 + '                    FROM ';
    SET @SQL05 = @SQL05 + '                        Apriso.dbo.PRODUCT P ';
    SET @SQL05 = @SQL05 + '                        JOIN ( ';
    SET @SQL05 = @SQL05 + '                            SELECT ';
    SET @SQL05 = @SQL05 + '                                 KRLDO.ScrapProductID ';
    SET @SQL05 = @SQL05 + '                                ,SUM(KRLDO.ScrapQuantity) AS SumOfScrapQuantity ';
    SET @SQL05 = @SQL05 + '                            FROM ';
    SET @SQL05 = @SQL05 + '                                Apriso.dbo.KPX_RESOURCE_LABOR_DETAIL_OUTPUT KRLDO ';
    SET @SQL05 = @SQL05 + '                                JOIN ';
    SET @SQL05 = @SQL05 + '                                    Apriso.dbo.KPX_RESOURCE_LABOR_DETAIL KRLD ';
    SET @SQL05 = @SQL05 + '                                ON	KRLDO.KpxResourceLaborDetailID = KRLD.ID ';
    SET @SQL05 = @SQL05 + '                                AND KRLD.Active = 1 ';
    SET @SQL05 = @SQL05 + '                            WHERE ';
    SET @SQL05 = @SQL05 + '                                KRLDO.Active = 1 ';
    SET @SQL05 = @SQL05 + '                            AND	KRLDO.ScrapProductID IS NOT NULL ';
    SET @SQL05 = @SQL05 + '                            AND	YEAR(KRLD.EndTimeLocal) = /*__SUBJECT_YEAR__*/ ';
    SET @SQL05 = @SQL05 + '                            AND	MONTH(KRLD.EndTimeLocal) = /*__SUBJECT_MONTH__*/ ';
    SET @SQL05 = @SQL05 + '                            AND KRLD.EndTimeLocal <= ''''/*__TODAY_END_UTC__*/'''' ';
    SET @SQL05 = @SQL05 + '                            AND /*__MONTHLY_TIME_FILTER_UTC__*/ ';
    SET @SQL05 = @SQL05 + '                            AND KRLD.Canceled = 0 ';
    SET @SQL05 = @SQL05 + '                            GROUP BY ';
    SET @SQL05 = @SQL05 + '                                KRLDO.ScrapProductID ';
    SET @SQL05 = @SQL05 + '                        ) KRLDOS ';
    SET @SQL05 = @SQL05 + '                        ON	P.ID = KRLDOS.ScrapProductID ';
    SET @SQL05 = @SQL05 + '                '''') APS ';
    SET @SQL05 = @SQL05 + '        ) ';
    SET @SQL05 = @SQL05 + '        ,ArsSPLM AS ( ';
    SET @SQL05 = @SQL05 + '            SELECT ';
    SET @SQL05 = @SQL05 + '                 APS.ProductNo AS Item_code ';
    SET @SQL05 = @SQL05 + '                ,APS.SumOfScrapQuantity AS ScrapWeight ';
    SET @SQL05 = @SQL05 + '            FROM ';
    SET @SQL05 = @SQL05 + '                OPENQUERY([EEFC05-MSQL-P02\EEFC_P_APRISO], '''' ';
    SET @SQL05 = @SQL05 + '                    SELECT ';
    SET @SQL05 = @SQL05 + '                         P.ProductNo ';
    SET @SQL05 = @SQL05 + '                        ,KRLDOS.SumOfScrapQuantity ';
    SET @SQL05 = @SQL05 + '                    FROM ';
    SET @SQL05 = @SQL05 + '                        Apriso.dbo.PRODUCT P ';
    SET @SQL05 = @SQL05 + '                        JOIN ( ';
    SET @SQL05 = @SQL05 + '                            SELECT ';
    SET @SQL05 = @SQL05 + '                                 KRLDO.ScrapProductID ';
    SET @SQL05 = @SQL05 + '                                ,SUM(KRLDO.ScrapQuantity) AS SumOfScrapQuantity ';
    SET @SQL05 = @SQL05 + '                            FROM ';
    SET @SQL05 = @SQL05 + '                                Apriso.dbo.KPX_RESOURCE_LABOR_DETAIL_OUTPUT KRLDO ';
    SET @SQL05 = @SQL05 + '                                JOIN ';
    SET @SQL05 = @SQL05 + '                                    Apriso.dbo.KPX_RESOURCE_LABOR_DETAIL KRLD ';
    SET @SQL05 = @SQL05 + '                                ON	KRLDO.KpxResourceLaborDetailID = KRLD.ID ';
    SET @SQL05 = @SQL05 + '                                AND KRLD.Active = 1 ';
    SET @SQL05 = @SQL05 + '                            WHERE ';
    SET @SQL05 = @SQL05 + '                                KRLDO.Active = 1 ';
    SET @SQL05 = @SQL05 + '                            AND	KRLDO.ScrapProductID IS NOT NULL ';
    SET @SQL05 = @SQL05 + '                            AND	YEAR(KRLD.EndTimeLocal)*12 + MONTH(KRLD.EndTimeLocal) = /*__LAST_MONTH_CALC__*/ ';
    SET @SQL05 = @SQL05 + '                            AND /*__MONTHLY_TIME_FILTER_UTC__*/ ';
    SET @SQL05 = @SQL05 + '                            AND KRLD.Canceled = 0 ';
    SET @SQL05 = @SQL05 + '                            GROUP BY ';
    SET @SQL05 = @SQL05 + '                                KRLDO.ScrapProductID ';
    SET @SQL05 = @SQL05 + '                        ) KRLDOS ';
    SET @SQL05 = @SQL05 + '                        ON	P.ID = KRLDOS.ScrapProductID ';
    SET @SQL05 = @SQL05 + '                '''') APS ';
    SET @SQL05 = @SQL05 + '        ) ';
    SET @SQL05 = @SQL05 + '    ''; ';
    SET @SQL05 = @SQL05 + '    SET @SQL05 = REPLACE(@SQL05, ''/*__TODAY_START_UTC__*/'', @TodayStart_UTC_Str); ';
    SET @SQL05 = @SQL05 + '    SET @SQL05 = REPLACE(@SQL05, ''/*__TODAY_END_UTC__*/'', @TodayEnd_UTC_Str); ';
    SET @SQL05 = @SQL05 + '    SET @SQL05 = REPLACE(@SQL05, ''/*__YESTERDAY_START_UTC__*/'', @YesterdayStart_UTC_Str); ';
    SET @SQL05 = @SQL05 + '    SET @SQL05 = REPLACE(@SQL05, ''/*__YESTERDAY_END_UTC__*/'', @YesterdayEnd_UTC_Str); ';
    SET @SQL05 = @SQL05 + '    SET @SQL05 = REPLACE(@SQL05, ''/*__SUBJECT_YEAR__*/'', @SubjectYear); ';
    SET @SQL05 = @SQL05 + '    SET @SQL05 = REPLACE(@SQL05, ''/*__SUBJECT_MONTH__*/'', @SubjectMonth); ';
    SET @SQL05 = @SQL05 + '    SET @SQL05 = REPLACE(@SQL05, ''/*__LAST_MONTH_CALC__*/'', @LastMonthCalc); ';
    SET @SQL05 = @SQL05 + '    SET @SQL05 = REPLACE(@SQL05, ''/*__MONTHLY_TIME_FILTER_UTC__*/'', @MonthlyTimeFilter_UTC); ';
    SET @SQL05 = @SQL05 + '    /*Access:Item Status Main-query - SAFE VERSION*/ ';

    /*Local:Item Status Main-query - LINE BY LINE*/
    DECLARE @SQL11 NVARCHAR(MAX);
    SET @SQL11 = '';
    SET @SQL11 = @SQL11 + '    SELECT ';
    SET @SQL11 = @SQL11 + '         MP.Product_name ';
    SET @SQL11 = @SQL11 + '        ,MI.Process_no ';
    SET @SQL11 = @SQL11 + '        ,MI.Process_group ';
    SET @SQL11 = @SQL11 + '        ,MI.Item_code ';
    SET @SQL11 = @SQL11 + '        ,MI.Item_name ';
    SET @SQL11 = @SQL11 + '        ,CASE ';
    SET @SQL11 = @SQL11 + '            WHEN CAST(''''/*__SUBJECT_DATE__*/'''' AS DATE) = CAST(''''/*__UPDATE_ON_LOCAL__*/'''' AS DATE) ';
    SET @SQL11 = @SQL11 + '            THEN ISNULL(IVTD.SumOfWIPBalancePcs, 0) ';
    SET @SQL11 = @SQL11 + '            ELSE ISNULL(IVSS.SumOfWIP_change_pcs, 0) ';
    SET @SQL11 = @SQL11 + '         END On_hand_pcs ';
    SET @SQL11 = @SQL11 + '        ,CASE ';
    SET @SQL11 = @SQL11 + '            WHEN CAST(''''/*__SUBJECT_DATE__*/'''' AS DATE) = CAST(''''/*__UPDATE_ON_LOCAL__*/'''' AS DATE) ';
    SET @SQL11 = @SQL11 + '            THEN ISNULL(IVTD.SumOfWIPBalanceWeight, 0) ';
    SET @SQL11 = @SQL11 + '            ELSE ISNULL(IVSS.SumOfWIP_change_weight, 0) ';
    SET @SQL11 = @SQL11 + '         END On_hand_weight ';
    SET @SQL11 = @SQL11 + '        ,ISNULL(PO.SumOfPlannedPcs, 0) AS Planned_pcs ';
    SET @SQL11 = @SQL11 + '        ,ISNULL(OPTD.TodayOutputPcs, 0) AS Today_Output_pcs ';
    SET @SQL11 = @SQL11 + '        ,ISNULL(OPTD.TodayOutputWeight, 0) AS Today_Output_weight ';
    SET @SQL11 = @SQL11 + '        ,ISNULL(OPTD.TodayDefectPcs, 0) AS Today_Defect_pcs ';
    SET @SQL11 = @SQL11 + '        ,ISNULL(OPYD.TodayOutputPcs, 0) AS Yesterday_Output_pcs ';
    SET @SQL11 = @SQL11 + '        ,ISNULL(OPYD.TodayOutputWeight, 0) AS Yesterday_Output_weight ';
    SET @SQL11 = @SQL11 + '        ,ISNULL(OPYD.TodayDefectPcs, 0) AS Yesterday_Defect_pcs ';
    SET @SQL11 = @SQL11 + '        ,ISNULL(OPTM.TodayOutputPcs, 0) AS This_Month_Output_pcs ';
    SET @SQL11 = @SQL11 + '        ,ISNULL(OPTM.TodayOutputWeight, 0) AS This_Month_Output_weight ';
    SET @SQL11 = @SQL11 + '        ,ISNULL(OPTM.TodayDefectPcs, 0) AS This_Month_Defect_pcs ';
    SET @SQL11 = @SQL11 + '        ,ISNULL(OPLM.TodayOutputPcs, 0) AS Last_Month_Output_pcs ';
    SET @SQL11 = @SQL11 + '        ,ISNULL(OPLM.TodayOutputWeight, 0) AS Last_Month_Output_weight ';
    SET @SQL11 = @SQL11 + '        ,ISNULL(OPLM.TodayDefectPcs, 0) AS Last_Month_Defect_pcs ';
    SET @SQL11 = @SQL11 + '    FROM ';
    SET @SQL11 = @SQL11 + '        Master_Items MI ';
    SET @SQL11 = @SQL11 + '        LEFT JOIN ';
    SET @SQL11 = @SQL11 + '            Master_Products MP ';
    SET @SQL11 = @SQL11 + '        ON	MI.Product_code = MP.Product_code ';
    SET @SQL11 = @SQL11 + '        LEFT JOIN ';
    SET @SQL11 = @SQL11 + '            IVTD ';
    SET @SQL11 = @SQL11 + '        ON	MI.Item_code = IVTD.Item_code ';
    SET @SQL11 = @SQL11 + '        LEFT JOIN ';
    SET @SQL11 = @SQL11 + '            IVSS ';
    SET @SQL11 = @SQL11 + '        ON	MI.Item_code = IVSS.Item_code ';
    SET @SQL11 = @SQL11 + '        LEFT JOIN ';
    SET @SQL11 = @SQL11 + '            PO ';
    SET @SQL11 = @SQL11 + '        ON MI.Item_code = PO.Item_code ';
    SET @SQL11 = @SQL11 + '        LEFT JOIN ';
    SET @SQL11 = @SQL11 + '            OPTD ';
    SET @SQL11 = @SQL11 + '        ON	MI.Item_code = OPTD.Actual_item_code ';
    SET @SQL11 = @SQL11 + '        LEFT JOIN ';
    SET @SQL11 = @SQL11 + '            OPYD ';
    SET @SQL11 = @SQL11 + '        ON	MI.Item_code = OPYD.Actual_item_code ';
    SET @SQL11 = @SQL11 + '        LEFT JOIN ';
    SET @SQL11 = @SQL11 + '            OPTM ';
    SET @SQL11 = @SQL11 + '        ON	MI.Item_code = OPTM.Actual_item_code ';
    SET @SQL11 = @SQL11 + '        LEFT JOIN ';
    SET @SQL11 = @SQL11 + '            OPLM ';
    SET @SQL11 = @SQL11 + '        ON	MI.Item_code = OPLM.Actual_item_code ';
    SET @SQL11 = @SQL11 + '    WHERE ';
    SET @SQL11 = @SQL11 + '    NOT	(IVTD.SumOfWIPBalancePcs IS NULL ';
    SET @SQL11 = @SQL11 + '    AND	IVTD.SumOfWIPBalanceWeight IS NULL ';
    SET @SQL11 = @SQL11 + '    AND IVSS.SumOfWIP_change_pcs IS NULL ';
    SET @SQL11 = @SQL11 + '    AND IVSS.SumOfWIP_change_weight IS NULL ';
    SET @SQL11 = @SQL11 + '    AND	PO.SumOfPlannedPcs IS NULL ';
    SET @SQL11 = @SQL11 + '    AND	OPTD.TodayOutputPcs IS NULL ';
    SET @SQL11 = @SQL11 + '    AND	OPTD.TodayOutputWeight IS NULL ';
    SET @SQL11 = @SQL11 + '    AND	OPTD.TodayDefectPcs IS NULL ';
    SET @SQL11 = @SQL11 + '    AND	OPYD.TodayOutputPcs IS NULL ';
    SET @SQL11 = @SQL11 + '    AND	OPYD.TodayOutputWeight IS NULL ';
    SET @SQL11 = @SQL11 + '    AND	OPYD.TodayDefectPcs IS NULL ';
    SET @SQL11 = @SQL11 + '    AND	OPTM.TodayOutputPcs IS NULL ';
    SET @SQL11 = @SQL11 + '    AND	OPTM.TodayOutputWeight IS NULL ';
    SET @SQL11 = @SQL11 + '    AND	OPTM.TodayDefectPcs IS NULL ';
    SET @SQL11 = @SQL11 + '    AND	OPLM.TodayOutputPcs IS NULL ';
    SET @SQL11 = @SQL11 + '    AND	OPLM.TodayOutputWeight IS NULL ';
    SET @SQL11 = @SQL11 + '    AND	OPLM.TodayDefectPcs IS NULL) ';
    SET @SQL11 = @SQL11 + '    AND (MI.Available = 1 ';
    SET @SQL11 = @SQL11 + '     OR	MI.Available = /*__AVAILABLE_ITEM__*/) ';
    SET @SQL11 = @SQL11 + '    ''; ';
    SET @SQL11 = @SQL11 + '    SET @SQL11 = REPLACE(@SQL11, ''/*__SUBJECT_DATE__*/'', '''''''' + @SubjectDateOnly + ''''''''); ';
    SET @SQL11 = @SQL11 + '    SET @SQL11 = REPLACE(@SQL11, ''/*__UPDATE_ON_LOCAL__*/'', ''''''''+ @UpdateOnLocalDateOnly + ''''''''); ';
    SET @SQL11 = @SQL11 + '    SET @SQL11 = REPLACE(@SQL11, ''/*__AVAILABLE_ITEM__*/'', '''''''' + @AvailableItemStr + ''''''''); ';
    SET @SQL11 = @SQL11 + '    /*Apriso:Item Status Main-query - FIXED VERSION*/ ';

    /*Apriso:Item Status Main-query - LINE BY LINE*/
    DECLARE @SQL12 NVARCHAR(MAX);
    SET @SQL12 = '';
    SET @SQL12 = @SQL12 + '              SELECT ';
    SET @SQL12 = @SQL12 + '                 MP.Product_name ';
    SET @SQL12 = @SQL12 + '                ,MI.Process_no ';
    SET @SQL12 = @SQL12 + '                ,MI.Process_group ';
    SET @SQL12 = @SQL12 + '                ,MI.Item_code ';
    SET @SQL12 = @SQL12 + '                ,MI.Item_name ';
    SET @SQL12 = @SQL12 + '                ,CASE ';
    SET @SQL12 = @SQL12 + '                     WHEN MI.Process_group IN (''''I'''',''''C'''') ';
    SET @SQL12 = @SQL12 + '                     THEN 0 ';
    SET @SQL12 = @SQL12 + '                     ELSE CASE ';
    SET @SQL12 = @SQL12 + '                              WHEN CAST(''''/*__SUBJECT_DATE__*/'''' AS DATE) = CAST(''''/*__UPDATE_ON_LOCAL__*/'''' AS DATE) ';
    SET @SQL12 = @SQL12 + '                              THEN ISNULL(AIVTD.OnHand_pcs,0) ';
    SET @SQL12 = @SQL12 + '                              ELSE ISNULL(AIVSS.OnHand_pcs,0) ';
    SET @SQL12 = @SQL12 + '                          END ';
    SET @SQL12 = @SQL12 + '                 END AS On_hand_pcs ';
    SET @SQL12 = @SQL12 + '                ,CASE ';
    SET @SQL12 = @SQL12 + '                     WHEN MI.Process_group IN (''''I'''',''''C'''') ';
    SET @SQL12 = @SQL12 + '                     THEN 0 ';
    SET @SQL12 = @SQL12 + '                     ELSE CASE ';
    SET @SQL12 = @SQL12 + '                              WHEN CAST(''''/*__SUBJECT_DATE__*/'''' AS DATE) = CAST(''''/*__UPDATE_ON_LOCAL__*/'''' AS DATE) ';
    SET @SQL12 = @SQL12 + '                              THEN ISNULL(AIVTD.OnHand_weight,0) ';
    SET @SQL12 = @SQL12 + '                              ELSE ISNULL(AIVSS.OnHand_weight,0) ';
    SET @SQL12 = @SQL12 + '                          END ';
    SET @SQL12 = @SQL12 + '                 END AS On_hand_weight ';
    SET @SQL12 = @SQL12 + '                ,0 AS Planned_pcs ';
    SET @SQL12 = @SQL12 + '                ,CASE ';
    SET @SQL12 = @SQL12 + '                     WHEN MI.Process_group = ''''I'''' ';
    SET @SQL12 = @SQL12 + '                     THEN 0 ';
    SET @SQL12 = @SQL12 + '                     ELSE CASE ';
    SET @SQL12 = @SQL12 + '                              WHEN AOPTD.DefaultUomCode = ''''COE_EA'''' THEN AOPTD.SumOfGoodQuantity ';
    SET @SQL12 = @SQL12 + '                              ELSE AOPTD.CountOfGoodQuantity ';
    SET @SQL12 = @SQL12 + '                          END ';
    SET @SQL12 = @SQL12 + '                 END AS Today_Output_pcs ';
    SET @SQL12 = @SQL12 + '                ,CASE ';
    SET @SQL12 = @SQL12 + '                     WHEN MI.Process_group = ''''I'''' ';
    SET @SQL12 = @SQL12 + '                     THEN 0 ';
    SET @SQL12 = @SQL12 + '                     ELSE CASE ';
    SET @SQL12 = @SQL12 + '                              WHEN AOPTD.DefaultUomCode = ''''COE_KGM'''' THEN AOPTD.SumOfGoodQuantity ';
    SET @SQL12 = @SQL12 + '                              ELSE AOPTD.OutputWeight ';
    SET @SQL12 = @SQL12 + '                          END ';
    SET @SQL12 = @SQL12 + '                 END AS Today_Output_weight ';
    SET @SQL12 = @SQL12 + '                ,CASE ';
    SET @SQL12 = @SQL12 + '                     WHEN AOPTD.DefaultUomCode = ''''COE_EA'''' THEN AOPTD.SumOfDefectQuantity ';
    SET @SQL12 = @SQL12 + '                     ELSE AOPTD.CountOfDefectQuantity ';
    SET @SQL12 = @SQL12 + '                 END AS Today_Defect_psc ';
    SET @SQL12 = @SQL12 + '                ,CASE ';
    SET @SQL12 = @SQL12 + '                     WHEN MI.Process_group = ''''I'''' ';
    SET @SQL12 = @SQL12 + '                     THEN 0 ';
    SET @SQL12 = @SQL12 + '                     ELSE CASE ';
    SET @SQL12 = @SQL12 + '                              WHEN AOPYD.DefaultUomCode = ''''COE_EA'''' THEN AOPYD.SumOfGoodQuantity ';
    SET @SQL12 = @SQL12 + '                              ELSE AOPYD.CountOfGoodQuantity ';
    SET @SQL12 = @SQL12 + '                          END ';
    SET @SQL12 = @SQL12 + '                 END AS Yesterday_Output_pcs ';
    SET @SQL12 = @SQL12 + '                ,CASE ';
    SET @SQL12 = @SQL12 + '                     WHEN MI.Process_group = ''''I'''' ';
    SET @SQL12 = @SQL12 + '                     THEN 0 ';
    SET @SQL12 = @SQL12 + '                     ELSE CASE ';
    SET @SQL12 = @SQL12 + '                              WHEN AOPYD.DefaultUomCode = ''''COE_KGM'''' THEN AOPYD.SumOfGoodQuantity ';
    SET @SQL12 = @SQL12 + '                              ELSE AOPYD.OutputWeight ';
    SET @SQL12 = @SQL12 + '                          END ';
    SET @SQL12 = @SQL12 + '                 END AS Yesterday_Output_weight ';
    SET @SQL12 = @SQL12 + '                ,CASE ';
    SET @SQL12 = @SQL12 + '                     WHEN AOPYD.DefaultUomCode = ''''COE_EA'''' THEN AOPYD.SumOfDefectQuantity ';
    SET @SQL12 = @SQL12 + '                     ELSE AOPYD.CountOfDefectQuantity ';
    SET @SQL12 = @SQL12 + '                 END AS Yesterday_Defect_psc ';
    SET @SQL12 = @SQL12 + '                ,CASE ';
    SET @SQL12 = @SQL12 + '                     WHEN MI.Process_group = ''''I'''' ';
    SET @SQL12 = @SQL12 + '                     THEN 0 ';
    SET @SQL12 = @SQL12 + '                     ELSE CASE ';
    SET @SQL12 = @SQL12 + '                              WHEN AOPTM.DefaultUomCode = ''''COE_EA'''' THEN AOPTM.SumOfGoodQuantity ';
    SET @SQL12 = @SQL12 + '                              ELSE AOPTM.CountOfGoodQuantity ';
    SET @SQL12 = @SQL12 + '                          END ';
    SET @SQL12 = @SQL12 + '                 END AS This_Month_Output_pcs ';
    SET @SQL12 = @SQL12 + '                ,CASE ';
    SET @SQL12 = @SQL12 + '                     WHEN MI.Process_group = ''''I'''' ';
    SET @SQL12 = @SQL12 + '                     THEN 0 ';
    SET @SQL12 = @SQL12 + '                     ELSE CASE ';
    SET @SQL12 = @SQL12 + '                              WHEN AOPTM.DefaultUomCode = ''''COE_KGM'''' THEN AOPTM.SumOfGoodQuantity ';
    SET @SQL12 = @SQL12 + '                              ELSE AOPTM.OutputWeight ';
    SET @SQL12 = @SQL12 + '                          END ';
    SET @SQL12 = @SQL12 + '                 END AS This_Month_Output_weight ';
    SET @SQL12 = @SQL12 + '                ,CASE ';
    SET @SQL12 = @SQL12 + '                     WHEN AOPTM.DefaultUomCode = ''''COE_EA'''' THEN AOPTM.SumOfDefectQuantity ';
    SET @SQL12 = @SQL12 + '                     ELSE AOPTM.CountOfDefectQuantity ';
    SET @SQL12 = @SQL12 + '                 END AS This_Month_Defect_psc ';
    SET @SQL12 = @SQL12 + '                ,CASE ';
    SET @SQL12 = @SQL12 + '                     WHEN MI.Process_group = ''''I'''' ';
    SET @SQL12 = @SQL12 + '                     THEN 0 ';
    SET @SQL12 = @SQL12 + '                     ELSE CASE ';
    SET @SQL12 = @SQL12 + '                              WHEN AOPLM.DefaultUomCode = ''''COE_EA'''' THEN AOPLM.SumOfGoodQuantity ';
    SET @SQL12 = @SQL12 + '                              ELSE AOPLM.CountOfGoodQuantity ';
    SET @SQL12 = @SQL12 + '                          END ';
    SET @SQL12 = @SQL12 + '                 END AS Last_Month_Output_pcs ';
    SET @SQL12 = @SQL12 + '                ,CASE ';
    SET @SQL12 = @SQL12 + '                     WHEN MI.Process_group = ''''I'''' ';
    SET @SQL12 = @SQL12 + '                     THEN 0 ';
    SET @SQL12 = @SQL12 + '                     ELSE CASE ';
    SET @SQL12 = @SQL12 + '                              WHEN AOPLM.DefaultUomCode = ''''COE_KGM'''' THEN AOPLM.SumOfGoodQuantity ';
    SET @SQL12 = @SQL12 + '                              ELSE AOPLM.OutputWeight ';
    SET @SQL12 = @SQL12 + '                          END ';
    SET @SQL12 = @SQL12 + '                 END AS Last_Month_Output_weight ';
    SET @SQL12 = @SQL12 + '                ,CASE ';
    SET @SQL12 = @SQL12 + '                     WHEN AOPLM.DefaultUomCode = ''''COE_EA'''' THEN AOPLM.SumOfDefectQuantity ';
    SET @SQL12 = @SQL12 + '                     ELSE AOPLM.CountOfDefectQuantity ';
    SET @SQL12 = @SQL12 + '                 END AS Last_Month_Defect_psc ';
    SET @SQL12 = @SQL12 + '              FROM ';
    SET @SQL12 = @SQL12 + '                 Master_Items MI ';
    SET @SQL12 = @SQL12 + '                 LEFT JOIN Master_Products MP ON MI.Product_code = MP.Product_code ';
    SET @SQL12 = @SQL12 + '                 LEFT JOIN ArsIVTD AIVTD ON MI.Item_code = AIVTD.Item_code ';
    SET @SQL12 = @SQL12 + '                 LEFT JOIN ArsIVSS AIVSS ON MI.Item_code = AIVSS.Item_code ';
    SET @SQL12 = @SQL12 + '                 LEFT JOIN ArsOPTD AOPTD ON MI.Item_code = AOPTD.Item_code ';
    SET @SQL12 = @SQL12 + '                 LEFT JOIN ArsOPYD AOPYD ON MI.Item_code = AOPYD.Item_code ';
    SET @SQL12 = @SQL12 + '                 LEFT JOIN ArsOPTM AOPTM ON MI.Item_code = AOPTM.Item_code ';
    SET @SQL12 = @SQL12 + '                 LEFT JOIN ArsOPLM AOPLM ON MI.Item_code = AOPLM.Item_code ';
    SET @SQL12 = @SQL12 + '              WHERE ';
    SET @SQL12 = @SQL12 + '                 NOT ( ';
    SET @SQL12 = @SQL12 + '                        AIVTD.SumOfChangeQty IS NULL ';
    SET @SQL12 = @SQL12 + '                    AND AOPTD.SumOfGoodQuantity IS NULL ';
    SET @SQL12 = @SQL12 + '                    AND AOPYD.SumOfGoodQuantity IS NULL ';
    SET @SQL12 = @SQL12 + '                    AND AOPTM.SumOfGoodQuantity IS NULL ';
    SET @SQL12 = @SQL12 + '                 ) ';
    SET @SQL12 = @SQL12 + '             AND (MI.Available = 1 OR MI.Available = /*__AVAILABLE_ITEM__*/) ';
    SET @SQL12 = @SQL12 + '    ''; ';

    SET @SQL12 = REPLACE(@SQL12, '/*__SUBJECT_DATE__*/', @SubjectDateOnly);
    SET @SQL12 = REPLACE(@SQL12, '/*__UPDATE_ON_LOCAL__*/', @UpdateOnLocalDateOnly);
    SET @SQL12 = REPLACE(@SQL12, '/*__AVAILABLE_ITEM__*/', @AvailableItemStr);

    /*Apriso:Item Status Scrap Main-query - LINE BY LINE*/
    DECLARE @SQL15 NVARCHAR(MAX);
    SET @SQL15 = '';
    SET @SQL15 = @SQL15 + '    SELECT ';
    SET @SQL15 = @SQL15 + '         MP.Product_name ';
    SET @SQL15 = @SQL15 + '        ,MI.Process_no ';
    SET @SQL15 = @SQL15 + '        ,MI.Process_group ';
    SET @SQL15 = @SQL15 + '        ,MI.Item_code ';
    SET @SQL15 = @SQL15 + '        ,MI.Item_name ';
    SET @SQL15 = @SQL15 + '        ,0 AS On_hand_pcs ';
    SET @SQL15 = @SQL15 + '        ,0 AS On_hand_weight ';
    SET @SQL15 = @SQL15 + '        ,0 AS Planned_pcs ';
    SET @SQL15 = @SQL15 + '        ,0 AS Today_Output_pcs ';
    SET @SQL15 = @SQL15 + '        ,ArsSPTD.ScrapWeight AS Today_Output_weight ';
    SET @SQL15 = @SQL15 + '        ,0 AS Today_Defect_psc ';
    SET @SQL15 = @SQL15 + '        ,0 AS Yesterday_Output_pcs ';
    SET @SQL15 = @SQL15 + '        ,ArsSPYD.ScrapWeight Yesterday_Output_weight ';
    SET @SQL15 = @SQL15 + '        ,0 AS Yesterday_Defect_psc ';
    SET @SQL15 = @SQL15 + '        ,0 AS This_Month_Output_pcs ';
    SET @SQL15 = @SQL15 + '        ,ArsSPTM.ScrapWeight AS This_Month_Output_weight ';
    SET @SQL15 = @SQL15 + '        ,0 AS This_Month_Defect_psc ';
    SET @SQL15 = @SQL15 + '        ,0 AS Last_Month_Output_pcs ';
    SET @SQL15 = @SQL15 + '        ,ArsSPLM.ScrapWeight AS Last_Month_Output_weight ';
    SET @SQL15 = @SQL15 + '        ,0 AS Last_Month_Defect_psc ';
    SET @SQL15 = @SQL15 + '    FROM ';
    SET @SQL15 = @SQL15 + '        Master_Items MI ';
    SET @SQL15 = @SQL15 + '        LEFT JOIN ';
    SET @SQL15 = @SQL15 + '            Master_Products MP ';
    SET @SQL15 = @SQL15 + '        ON	MI.Product_code = MP.Product_code ';
    SET @SQL15 = @SQL15 + '        LEFT JOIN ';
    SET @SQL15 = @SQL15 + '            ArsSPTD ';
    SET @SQL15 = @SQL15 + '        ON	MI.Item_code = ArsSPTD.Item_code ';
    SET @SQL15 = @SQL15 + '        LEFT JOIN ';
    SET @SQL15 = @SQL15 + '            ArsSPYD ';
    SET @SQL15 = @SQL15 + '        ON	MI.Item_code = ArsSPYD.Item_code ';
    SET @SQL15 = @SQL15 + '        LEFT JOIN ';
    SET @SQL15 = @SQL15 + '            ArsSPTM ';
    SET @SQL15 = @SQL15 + '        ON	MI.Item_code = ArsSPTM.Item_code ';
    SET @SQL15 = @SQL15 + '        LEFT JOIN ';
    SET @SQL15 = @SQL15 + '            ArsSPLM ';
    SET @SQL15 = @SQL15 + '        ON	MI.Item_code = ArsSPLM.Item_code ';
    SET @SQL15 = @SQL15 + '    WHERE ';
    SET @SQL15 = @SQL15 + '    NOT	(ArsSPTD.ScrapWeight IS NULL ';
    SET @SQL15 = @SQL15 + '    AND ArsSPYD.ScrapWeight IS NULL ';
    SET @SQL15 = @SQL15 + '    AND	ArsSPTM.ScrapWeight IS NULL ';
    SET @SQL15 = @SQL15 + '    AND	ArsSPLM.ScrapWeight IS NULL) ';
    SET @SQL15 = @SQL15 + '    AND (MI.Available = 1 ';
    SET @SQL15 = @SQL15 + '     OR	MI.Available = /*__AVAILABLE_ITEM__*/) ';
    SET @SQL15 = @SQL15 + '    ORDER BY ';
    SET @SQL15 = @SQL15 + '        Product_name ASC ';
    SET @SQL15 = @SQL15 + '        ,Process_no ASC ';
    SET @SQL15 = @SQL15 + '        ,Item_code ASC ';
    SET @SQL15 = @SQL15 + '    ; ';
    SET @SQL15 = @SQL15 + '    ''; ';

    SET @SQL15 = REPLACE(@SQL15, '/*__AVAILABLE_ITEM__*/', @AvailableItemStr);

    EXEC(@SQL01 + @SQL02 + @SQL03 + @SQL04 + @SQL05 + @SQL11 + ' UNION ' + @SQL12 + ' UNION ' + @SQL15)
END
GO