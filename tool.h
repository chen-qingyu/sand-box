#ifndef TOOL_H
#define TOOL_H

#include <QString>
#include <QStringList>
#include <QTableWidget>

class Tool
{
public:
    static const QString DATETIME_FORMAT;

    static void setTableHeaders(QTableWidget* table, const QStringList& horizontalLabels);
    static void appendTableRow(QTableWidget* table, const QStringList& items);
};

#endif // TOOL_H
