#ifndef UTILITY_H
#define UTILITY_H

#include <QStringList>
#include <QTableWidget>

class Utility
{
public:
    static void setTableHeaders(QTableWidget* table, const QStringList& headers);
    static void appendTableRow(QTableWidget* table, const QStringList& items);
};

#endif // UTILITY_H
