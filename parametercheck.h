#ifndef PARAMETERCHECK_H
#define PARAMETERCHECK_H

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
    void display(int row);

private:
    Ui::ParameterCheck *ui;
};

#endif // PARAMETERCHECK_H
