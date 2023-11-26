#include "tool.h"

#include <QHeaderView>

const QString Tool::DATETIME_FORMAT = "yyyy.MM.dd HH:mm:ss";

void Tool::setTableHeaders(QTableWidget *table, const QStringList &horizontalLabels)
{
    table->setColumnCount(horizontalLabels.size());
    table->setHorizontalHeaderLabels(horizontalLabels);
    table->horizontalHeader()->setSectionResizeMode(QHeaderView::Stretch);

    table->verticalHeader()->setSectionResizeMode(QHeaderView::ResizeToContents);

    table->setEditTriggers(QAbstractItemView::NoEditTriggers);
}

void Tool::appendTableRow(QTableWidget *table, const QStringList &items)
{
    int row = table->rowCount();
    table->insertRow(row);

    for (int c = 0; c < items.size(); ++c) {
        auto item = new QTableWidgetItem(items[c]);
        item->setTextAlignment(Qt::AlignCenter);
        table->setItem(row, c, item);
    }
}
