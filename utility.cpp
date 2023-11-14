#include "utility.h"

#include <QHeaderView>

void Utility::setTableHeaders(QTableWidget *table, const QStringList &headers)
{
    table->setColumnCount(headers.size());
    table->setHorizontalHeaderLabels(headers);
    table->horizontalHeader()->setSectionResizeMode(QHeaderView::Stretch);
}

void Utility::appendTableRow(QTableWidget *table, const QStringList &items)
{
    int row = table->rowCount();
    table->insertRow(row);

    for (int c = 0; c < items.size(); ++c) {
        auto item = new QTableWidgetItem(items[c]);
        item->setTextAlignment(Qt::AlignCenter);
        table->setItem(row, c, item);
    }
}
