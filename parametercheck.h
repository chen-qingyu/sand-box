#ifndef PARAMETERCHECK_H
#define PARAMETERCHECK_H

#include <QTableWidget>
#include <QWidget>

namespace Ui {
class ParameterCheck;
}

class ParameterCheck : public QWidget
{
    Q_OBJECT

public:
    explicit ParameterCheck(QWidget *parent = nullptr);
    ~ParameterCheck();

public slots:
    void display(int row) const;

private:
    Ui::ParameterCheck *ui;

    void displayTable(QTableWidget *table, int index) const;
};

#endif // PARAMETERCHECK_H
