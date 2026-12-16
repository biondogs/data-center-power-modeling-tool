-- The workbook migration already shifted canonical planned ends. Only legacy
-- spellings still represent an exclusive end; actuals and horizons never do.
CREATE TEMP TABLE legacy_quarters AS
WITH dates(original) AS (
    SELECT horizonStart FROM Scenario UNION SELECT horizonEnd FROM Scenario
    UNION SELECT startQuarter FROM LineItem UNION SELECT endQuarter FROM LineItem
    UNION SELECT actualStartQuarter FROM LineItem UNION SELECT actualEndQuarter FROM LineItem
), normalized AS (
    SELECT original, upper(replace(original, '-', '')) AS quarter
    FROM dates WHERE length(original) IN (6, 7)
)
SELECT original, quarter,
    CASE substr(quarter, 6)
        WHEN '1' THEN printf('%04dQ4', substr(quarter, 1, 4) - 1)
        ELSE substr(quarter, 1, 5) || (substr(quarter, 6) - 1)
    END AS inclusiveEnd
FROM normalized
WHERE quarter GLOB '[0-9][0-9][0-9][0-9]Q[1-4]' AND original <> quarter;

UPDATE Scenario SET
    horizonStart = coalesce((SELECT quarter FROM legacy_quarters WHERE original = horizonStart), horizonStart),
    horizonEnd = coalesce((SELECT quarter FROM legacy_quarters WHERE original = horizonEnd), horizonEnd)
WHERE horizonStart IN (SELECT original FROM legacy_quarters)
   OR horizonEnd IN (SELECT original FROM legacy_quarters);

UPDATE LineItem SET
    startQuarter = coalesce((SELECT quarter FROM legacy_quarters WHERE original = startQuarter), startQuarter),
    endQuarter = coalesce((SELECT inclusiveEnd FROM legacy_quarters WHERE original = endQuarter), endQuarter),
    actualStartQuarter = coalesce((SELECT quarter FROM legacy_quarters WHERE original = actualStartQuarter), actualStartQuarter),
    actualEndQuarter = coalesce((SELECT quarter FROM legacy_quarters WHERE original = actualEndQuarter), actualEndQuarter)
WHERE startQuarter IN (SELECT original FROM legacy_quarters)
   OR endQuarter IN (SELECT original FROM legacy_quarters)
   OR actualStartQuarter IN (SELECT original FROM legacy_quarters)
   OR actualEndQuarter IN (SELECT original FROM legacy_quarters);

DROP TABLE temp.legacy_quarters;
