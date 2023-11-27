#ifndef PARAMETERQUERY_H
#define PARAMETERQUERY_H

#include <QTableWidget>
#include <QWidget>

namespace Ui {
class ParameterQuery;
}

class ParameterQuery : public QWidget
{
    Q_OBJECT

public:
    explicit ParameterQuery(QWidget *parent = nullptr);
    ~ParameterQuery();

public slots:
    void display(int row) const;

private:
    Ui::ParameterQuery *ui;

    void showTable(QTableWidget *table, int index) const;
    void showCompare(QTableWidget *thisTable, QTableWidget *thatTable, int rowCnt, int colCnt) const;
};

#endif // PARAMETERQUERY_H
