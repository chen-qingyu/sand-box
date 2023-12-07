#ifndef STATIONINFORMATION_H
#define STATIONINFORMATION_H

#include <QWidget>

namespace Ui
{
class StationInformation;
}

class StationInformation : public QWidget
{
    Q_OBJECT

public:
    explicit StationInformation(QWidget* parent = nullptr);
    ~StationInformation();

private:
    Ui::StationInformation* ui;
};

#endif // STATIONINFORMATION_H
